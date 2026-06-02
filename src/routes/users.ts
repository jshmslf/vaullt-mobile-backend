import { Router, Request, Response } from 'express'
import bcrypt from 'bcryptjs'
import { db } from '../db/client'
import { users } from '../db/schema'
import { eq, or } from 'drizzle-orm'
import { generateUniquePublicId } from '../utils/generatePublicId'

const router = Router();

// POST /user/login
router.post('/login', async (req: Request, res: Response) => {
    const { identifier, masterPassword } = req.body;

    if (!identifier || !masterPassword) {
        res.status(400).json({ error: 'identifier and masterPassword are required' });
        return;
    }

    const result = await db
        .select()
        .from(users)
        .where(
            or(
                eq(users.email, identifier.toLowerCase().trim()),
                eq(users.username, identifier.toLowerCase().trim())
            )
        )
        .limit(1);
    
    if (result.length === 0) {
        res.status(404).json({ error: 'User not found' });
        return;
    }

    const user = result[0];

    const isValid = await bcrypt.compare(masterPassword, user.masterHash);
    if (!isValid) {
        res.status(401).json({ error: 'Incorrect password' });
        return;
    }

    res.json({
        message: 'Login successful',
        user: {
            id: user.id,
            publicId: user.publicId,
            email: user.email,
            username: user.username,
            firstName: user.firstName,
            middleName: user.middleName,
            surname: user.surname,
            avatarUrl: user.avatarUrl
        }
    })
})

// POST /users/register
router.post('/register', async (req: Request, res: Response) => {
    const {
        email,
        username,
        firstName,
        middleName,
        surname,
        masterPassword,
        appPin,
        avatarUrl,
    } = req.body;

    // Validation

    if (!email || !username || !firstName || !surname || !masterPassword || !appPin ) {
        res.status(400).json({ error: 'email, username, firstName, surname, masterPassword, and pin are required' });
        return;
    }

    if (masterPassword.length < 8) {
        res.status(400).json({ error: 'masterPassword must be at least 8 characters'})
        return;
    }

    const hasUppercase = /[A-Z]/.test(masterPassword);
    const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(masterPassword);

    if (!hasUppercase) {
        res.status(400).json({ error: 'masterPassword must contain at least 1 uppercase letter'})
        return;
    }

    if (!hasSpecialChar) {
        res.status(400).json({ error: 'masterPassword must contain at least 1 special character'})
        return;
    }

    const usernameRegex = /^[a-zA-Z0-9_]{3,50}$/;
    if (!usernameRegex.test(username)) {
        res.status(400).json({
            error: 'username must be 3-50 characters, letters,, numbers and underscores(-) only'
        })
    }

    const pinRegex = /^\d{4}$/;
    if (!pinRegex.test(appPin)) {
        res.status(400).json({ error: 'appPin must be exactly 4 digits'})
        return;
    }

    const existingEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase().trim()))
        .limit(1);
    
    if (existingEmail.length > 0) {
        res.status(409).json({ error: 'Email already registered'})
        return;
    }

    const existingUsername = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, username.toLowerCase().trim()))
        .limit(1);

    if (existingUsername.length > 0) {
        res.status(409).json({ error: 'Username already taken' });
        return;
    }

    const publicId = await generateUniquePublicId();

    const rounds = parseInt(process.env.BCRPYT_ROUNDS || '12');
    const [masterHash, appPinHash] = await Promise.all([
        bcrypt.hash(masterPassword, rounds),
        bcrypt.hash(appPin, rounds),
    ]);

    const [newUser] = await db
        .insert(users)
        .values({
            publicId,
            email: email.toLowerCase().trim(),
            username: username.toLowerCase().trim(),
            firstName: firstName.trim(),
            middleName: middleName ? middleName.trim() : null,
            surname: surname.trim(),
            avatarUrl: avatarUrl || null,
            masterHash,
            appPinHash,
        })
        .returning({
            id: users.id,
            publicId: users.publicId,
            email: users.email,
            username: users.username,
            firstName: users.firstName,
            middleName: users.middleName,
            surname: users.surname,
            avatarUrl: users.avatarUrl,
            createdAt: users.createdAt,
        });
    
    res.status(201).json({
        message: 'User registered successfully',
        user: newUser,
    })
})

// GET /users
//  GET all users
router.get('/', async (req: Request, res: Response) => {
    const allUsers = await db
        .select({
            id:         users.id,
            publicId:   users.publicId,
            email:      users.email,
            username:   users.username,
            firstName:  users.firstName,
            middleName: users.middleName,
            surname:    users.surname,
            avatarUrl:  users.avatarUrl,
            createdAt:  users.createdAt,
        })
        .from(users);
    
    res.json({
        count: allUsers.length,
        users: allUsers,
    })
})

// GET single user by publicId or Username
router.get('/:identifier', async (req: Request, res: Response) => {
    const identifier = req.params.identifier as string;

    const result = await db
        .select({
            id: users.id,
            publicId: users.publicId,
            email: users.email,
            username: users.username,
            firstName: users.firstName,
            middleName: users.middleName,
            surname: users.surname,
            avatarUrl: users.avatarUrl,
            createdAt: users.createdAt,
        })
        .from(users)
        .where(
            or(
                eq(users.publicId, identifier.toUpperCase()),
                eq(users.username, identifier.toLowerCase())
            )
        )
        .limit(1);
    
    if (result.length === 0) {
        res.status(404).json({ error: 'User not found' });
        return;
    }

    res.json({ user: result[0]})
})

// DELETE
// DELETE user by publicId or Username
router.delete('/:identifier', async (req: Request, res: Response) => {
    const identifier = req.params.identifier as string;

    const existing = await db
        .select({ id: users.id, publicId: users.publicId, username: users.username })
        .from(users)
        .where(
            or(
                eq(users.publicId, identifier.toUpperCase()),
                eq(users.username, identifier.toLowerCase())
            )
        )
        .limit(1);

    if (existing.length === 0) {
        res.status(400).json({ error: 'User not found' })
        return;
    }

    await db
        .delete(users)
        .where(eq(users.id, existing[0].id));
    
    res.json({
        message: 'User deleted successfully',
        deleted: {
            publicId: existing[0].publicId,
            username: existing[0].username
        }
    })
})

export default router;