import { Router, Request, Response } from 'express';
import { db } from '../db/client';
import { vaultEntries, vaultCredentials, passwordHistory, categories } from '../db/schema';
import { eq, and, desc, isNull } from 'drizzle-orm';
import { encrypt, decrypt } from '../utils/crypto';

const router = Router();

// Categories

// GET /vault/categories
router.get('/categories', async (req: Request, res: Response) => {
    const { userId } = req.query;

    // global defaults only — userId must be null so user-scoped rows can't leak in
    const defaultCats = await db
        .select()
        .from(categories)
        .where(and(
            eq(categories.isDefault, true),
            isNull(categories.userId),
        ));

    // user's own custom (non-default) categories
    let userCats: typeof defaultCats = [];
    if (userId && userId !== 'any') {
        userCats = await db
        .select()
        .from(categories)
        .where(and(
            eq(categories.userId, userId as string),
            eq(categories.isDefault, false),
        ));
    }

    // deduplicate by name — handles duplicate rows with different IDs (e.g. seed ran twice)
    const seen = new Set<string>();
    const unique = [...defaultCats, ...userCats].filter(c => {
        const key = c.name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });

    res.json({ categories: unique });
});

// POST /vault/categories create custom category
router.post('/categories', async (req: Request, res: Response) => {
    const { userId, name, icon, color } = req.body;

    if (!userId || !name) {
        res.status(400).json({ error: 'userId and name are required' });
        return;
    }

    const [newCat] = await db
        .insert(categories)
        .values({ userId, name: name.trim(), icon, color, isDefault: false })
        .returning();

    res.status(201).json({ message: 'Category created', category: newCat });
})

// DELETE delete custom category not default
router.delete('/categories/:id', async (req: Request, res: Response) => {
    const id = req.params.id as string;

    const existing = await db
        .select()
        .from(categories)
        .where(eq(categories.id, id))
        .limit(1);

    if (existing.length === 0) {
        res.status(404).json({ error: 'Category not found' })
        return;
    }

    if (existing[0].isDefault) {
        res.status(403).json({ error: 'Cannot delete a default category' });
        return;
    }

    await db.delete(categories).where(eq(categories.id, id));
    res.json({ message: 'Category deleted successfully' })
})

// LOGO SEARCH

// GET /vault/logo-search?q=xxx
router.get('/logo-search', async (req: Request, res: Response) => {
    const { q } = req.query;
    if (!q) { res.json({ results: [] }); return; }
    const secretKey = process.env.LOGO_DEV_SECRET_KEY;
    console.log('[logo-search] q=', q, '| key=', secretKey ? 'SET' : 'MISSING');
    try {
        const url = `https://api.logo.dev/search?q=${encodeURIComponent(q as string)}`;
        const response = await fetch(url, {
            headers: { Authorization: `Bearer ${secretKey}` },
        });
        const data = await response.json() as any[];
        console.log('[logo-search] raw response status=', response.status, 'count=', Array.isArray(data) ? data.length : 'not array', 'sample=', JSON.stringify(data).slice(0, 200));
        res.json({ results: Array.isArray(data) ? data.slice(0, 5) : [] });
    } catch (e) {
        console.error('[logo-search] error:', e);
        res.json({ results: [] });
    }
});

// VAULT ENTRIES

// GET /vault/entries/?userId=xxx
router.get('/entries', async (req: Request, res: Response) => {
    const { userId } = req.query;

    if (!userId) {
        res.status(400).json({ error: 'userid is required' })
        return
    }

    const entries = await db
        .select({
            id: vaultEntries.id,
            name: vaultEntries.name,
            websiteUrl: vaultEntries.websiteUrl,
            notes: vaultEntries.notes,
            isFavorite: vaultEntries.isFavorite,
            logoDomain: vaultEntries.logoDomain,
            lastChangedAt: vaultEntries.lastChangedAt,
            createdAt: vaultEntries.createdAt,
            categoryId: vaultEntries.categoryId,
            categoryName: categories.name,
            categoryIcon: categories.icon,
            categoryColor: categories.color,
            credIdentifiers: vaultCredentials.credIdentifiers,
            credUsername:    vaultCredentials.credUsername,
            credEmail:       vaultCredentials.credEmail,
        })
        .from(vaultEntries)
        .leftJoin(categories, eq(vaultEntries.categoryId, categories.id))
        .leftJoin(vaultCredentials, eq(vaultCredentials.entryId, vaultEntries.id))
        .where(eq(vaultEntries.userId, userId as string))
        .orderBy(desc(vaultEntries.isFavorite), desc(vaultEntries.updatedAt))

    res.json({ count: entries.length, entries })
})

// GET /vault/entries/:id
router.get('/entries/:id', async (req: Request, res: Response) => {
    const id = req.params.id as string;

    const entryRows = await db
        .select({
            id: vaultEntries.id,
            name: vaultEntries.name,
            websiteUrl: vaultEntries.websiteUrl,
            notes: vaultEntries.notes,
            isFavorite: vaultEntries.isFavorite,
            logoDomain: vaultEntries.logoDomain,
            lastChangedAt: vaultEntries.lastChangedAt,
            createdAt: vaultEntries.createdAt,
            categoryId: vaultEntries.categoryId,
            categoryName: categories.name,
            categoryIcon: categories.icon,
            categoryColor: categories.color,
        })
        .from(vaultEntries)
        .leftJoin(categories, eq(vaultEntries.categoryId, categories.id))
        .where(eq(vaultEntries.id, id))
        .limit(1)

    if (entryRows.length === 0) {
        res.status(404).json({ error: 'Entry not found' })
        return;
    }

    const credentials = await db
        .select()
        .from(vaultCredentials)
        .where(eq(vaultCredentials.entryId, id))

    const decryptedCreds = credentials.map(c => ({
        id:              c.id,
        credType:        c.credType,
        credIdentifiers: c.credIdentifiers,
        credUsername:    c.credUsername,
        credEmail:       c.credEmail,
        password:        decrypt(c.encryptedSecret, c.iv),
        createdAt:       c.createdAt,
    }));

    const lastChanged = entryRows[0].lastChangedAt;
    const ageInDays = lastChanged
        ? Math.floor((Date.now() - new Date(lastChanged).getTime()) / (1000 * 60 * 60 * 24))
        : null;

    res.json({
        entry: {
            ...entryRows[0],
            ageInDays,
            passwordHealth:
                ageInDays === null ? 'unknown'
                    : ageInDays >= 90 ? 'overdue'
                        : ageInDays >= 75 ? 'aging'
                            : 'healthy'
        },
        credentials: decryptedCreds
    })
})

// POST /vault/entries create new entry
router.post('/entries', async (req: Request, res: Response) => {
    const {
        userId,
        categoryId,
        name,
        websiteUrl,
        notes,
        isFavorite,
        logoDomain,
        identifiers,  // [{ label, value }]
        password,
        secretType,
        // backward compat
        credUsername,
        credEmail,
    } = req.body;

    if (!userId || !name || !password) {
        res.status(400).json({ error: 'userId, name, and password are required' })
        return;
    }

    const [newEntry] = await db
        .insert(vaultEntries)
        .values({
            userId,
            categoryId: categoryId || null,
            name: name.trim(),
            websiteUrl: websiteUrl || null,
            notes: notes || null,
            isFavorite: isFavorite || false,
            logoDomain: logoDomain || null,
            lastChangedAt: new Date(),
        })
        .returning()

    const { encrypted, iv } = encrypt(password);

    const identifierList = Array.isArray(identifiers) && identifiers.length > 0
        ? identifiers
        : (credUsername || credEmail)
            ? [{ label: credEmail ? 'Email' : 'Username', value: credUsername || credEmail }]
            : [];

    const firstValue = identifierList[0]?.value || null;

    const [newCreds] = await db
        .insert(vaultCredentials)
        .values({
            entryId:         newEntry.id,
            userId,
            credType:        secretType || 'password',
            credIdentifiers: identifierList.length > 0 ? JSON.stringify(identifierList) : null,
            credUsername:    firstValue,
            encryptedSecret: encrypted,
            iv,
        })
        .returning()

    res.status(201).json({
        message: 'Vault entry created!',
        entry:       newEntry,
        credentials: newCreds,
    })
})

// PATCH /vault/entries/:id
router.patch('/entries/:id', async (req: Request, res: Response) => {
    const id = req.params.id as string;
    const {
        name,
        categoryId,
        websiteUrl,
        notes,
        isFavorite,
        logoDomain,
        credUsername,
        credEmail,
        password,
        identifiers,
        secretType,
    } = req.body;

    const existing = await db
        .select()
        .from(vaultEntries)
        .where(eq(vaultEntries.id, id))
        .limit(1)

    if (existing.length === 0) {
        res.status(404).json({ error: 'Entry not found' })
        return;
    }

    // Always update entry fields
    await db
        .update(vaultEntries)
        .set({
            name:         name ?? existing[0].name,
            categoryId:   categoryId !== undefined ? (categoryId || null) : existing[0].categoryId,
            websiteUrl:   websiteUrl ?? existing[0].websiteUrl,
            notes:        notes ?? existing[0].notes,
            isFavorite:   isFavorite ?? existing[0].isFavorite,
            logoDomain:   logoDomain !== undefined ? (logoDomain || null) : existing[0].logoDomain,
            ...(password ? { lastChangedAt: new Date() } : {}),
            updatedAt:    new Date(),
        })
        .where(eq(vaultEntries.id, id))

    // Update credentials if any credential-related field was sent
    const hasCredUpdate = password !== undefined || identifiers !== undefined
        || secretType !== undefined || credUsername !== undefined || credEmail !== undefined;

    if (hasCredUpdate) {
        const oldCreds = await db
            .select()
            .from(vaultCredentials)
            .where(eq(vaultCredentials.entryId, id))
            .limit(1);

        const identifierList = Array.isArray(identifiers) && identifiers.length > 0 ? identifiers : null;
        const firstValue = identifierList?.[0]?.value ?? null;

        if (password) {
            if (oldCreds.length > 0) {
                await db.insert(passwordHistory).values({
                    entryId:         id,
                    userId:          existing[0].userId,
                    encryptedSecret: oldCreds[0].encryptedSecret,
                    iv:              oldCreds[0].iv,
                })
            }

            const { encrypted, iv } = encrypt(password);
            await db
                .update(vaultCredentials)
                .set({
                    encryptedSecret: encrypted,
                    iv,
                    credType:        secretType        ?? oldCreds[0]?.credType,
                    credIdentifiers: identifierList    ? JSON.stringify(identifierList) : oldCreds[0]?.credIdentifiers,
                    credUsername:    firstValue        ?? credUsername ?? oldCreds[0]?.credUsername,
                    credEmail:       credEmail         ?? oldCreds[0]?.credEmail,
                    updatedAt:       new Date(),
                })
                .where(eq(vaultCredentials.entryId, id))
        } else {
            await db
                .update(vaultCredentials)
                .set({
                    credType:        secretType     ?? oldCreds[0]?.credType,
                    credIdentifiers: identifierList ? JSON.stringify(identifierList) : oldCreds[0]?.credIdentifiers,
                    credUsername:    firstValue     ?? credUsername ?? oldCreds[0]?.credUsername,
                    credEmail:       credEmail      ?? oldCreds[0]?.credEmail,
                    updatedAt:       new Date(),
                })
                .where(eq(vaultCredentials.entryId, id))
        }
    }

    res.json({ message: 'Entry updated successfully!' })
})

// DELETE delete entry
router.delete('/entries/:id', async (req: Request, res: Response) => {
    const id = req.params.id as string;

    const existing = await db
        .select({ id: vaultEntries.id })
        .from(vaultEntries)
        .where(eq(vaultEntries.id, id))
        .limit(1)

    if (existing.length === 0) {
        res.status(404).json({ error: 'Entry ot found' })
        return;
    }

    await db.delete(vaultEntries).where(eq(vaultEntries.id, id))
    res.json({ message: 'Entry deleted successfully' })
})

// PASSWORD HISTORY
// GET get password history for an entry
router.get('/entries/:id/history', async (req: Request, res: Response) => {
    const id = req.params.id as string;

    const history = await db
        .select()
        .from(passwordHistory)
        .where(eq(passwordHistory.entryId, id))
        .orderBy(desc(passwordHistory.changedAt));

    const decryptedHistory = history.map(h => ({
        id:        h.id,
        changedAt: h.changedAt,
        password:  decrypt(h.encryptedSecret, h.iv),
    }));

    res.json({ count: decryptedHistory.length, history: decryptedHistory });
});

export default router;