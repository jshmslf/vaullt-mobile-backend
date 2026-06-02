import { db } from './client';
import { vaultEntries, vaultCredentials, categories, users } from './schema';
import { eq, and } from 'drizzle-orm';
import { encrypt } from '../utils/crypto';

function daysAgo(n: number): Date {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d;
}

async function seedHealthTest() {
    const allUsers = await db.select({ id: users.id }).from(users).limit(1);
    if (allUsers.length === 0) {
        console.error('No users found — register an account first.');
        process.exit(1);
    }
    const userId = allUsers[0].id;
    console.log('Using userId:', userId);

    const allCats = await db.select({ id: categories.id, name: categories.name }).from(categories);
    const banking = allCats.find(c => c.name === 'Banking')?.id ?? null;
    const email   = allCats.find(c => c.name === 'Email')?.id   ?? null;

    const TEST_ENTRIES = [
        {
            name:       'BDO Online Banking',
            categoryId: banking,
            daysOld:    100,
            username:   'jsmith',
            password:   'OldPassword123!',
            logoDomain: 'bdo.com.ph',
        },
        {
            name:       'Gmail',
            categoryId: email,
            daysOld:    80,
            username:   'jsmith@gmail.com',
            password:   'AnotherOld456!',
            logoDomain: 'gmail.com',
        },
    ];

    for (const t of TEST_ENTRIES) {
        const existing = await db
            .select({ id: vaultEntries.id })
            .from(vaultEntries)
            .where(and(eq(vaultEntries.userId, userId), eq(vaultEntries.name, t.name)))
            .limit(1);

        if (existing.length > 0) {
            console.log(`Skipping "${t.name}" — already exists.`);
            continue;
        }

        const lastChangedAt = daysAgo(t.daysOld);

        const [entry] = await db
            .insert(vaultEntries)
            .values({
                userId,
                categoryId:    t.categoryId,
                name:          t.name,
                isFavorite:    false,
                logoDomain:    t.logoDomain,
                lastChangedAt,
            })
            .returning();

        const { encrypted, iv } = encrypt(t.password);

        await db.insert(vaultCredentials).values({
            entryId:         entry.id,
            userId,
            credType:        'password',
            credIdentifiers: JSON.stringify([{ label: 'Username', value: t.username }]),
            credUsername:    t.username,
            encryptedSecret: encrypted,
            iv,
        });

        const status = t.daysOld >= 90 ? 'OVERDUE' : 'AGING';
        console.log(`Created "${t.name}" — ${t.daysOld} days old → ${status}`);
    }

    console.log('Done!');
    process.exit(0);
}

seedHealthTest();
