import { db } from '../db/client'
import { users } from '../db/schema'
import { eq } from 'drizzle-orm'

const CHAR = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generate(): string {
    const part1 = Array.from({ length: 3 }, () => '0123456789'[Math.floor(Math.random() * 10)]).join('');
    const part2 = Array.from({ length: 3 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('');
    const part3 = Array.from({ length: 3 }, () => '0123456789'[Math.floor(Math.random() * 10)]).join('');
    const part4 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)];

    return `${part1}${part2}${part3}${part4}`;
}

export async function generateUniquePublicId(): Promise<string> {
    let attempts = 0;

    while (attempts < 10) {
        const id = generate();

        const existing = await db
            .select({ publicId: users.publicId })
            .from(users)
            .where(eq(users.publicId, id))
            .limit(1)

        if (existing.length === 0) return id;

        attempts++;
    }

    throw new Error('Failed to generate a unique public ID after 10 attempts')
}