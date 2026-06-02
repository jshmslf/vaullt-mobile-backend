import { db } from './client';
import { categories } from './schema';
import { eq } from 'drizzle-orm';

const DEFAULT_CATEGORIES = [
    { name: 'Social',        icon: 'ti-social',          color: '#60a5fa', isDefault: true },
    { name: 'Email',         icon: 'ti-mail',             color: '#f87171', isDefault: true },
    { name: 'Banking',       icon: 'ti-building-bank',    color: '#4ade80', isDefault: true },
    { name: 'PIN Code',      icon: 'ti-keyframe',         color: '#f59e0b', isDefault: true },
    { name: 'Passkey',       icon: 'ti-fingerprint',      color: '#a78bfa', isDefault: true },
    { name: 'Secret Code',   icon: 'ti-lock-password',    color: '#f472b6', isDefault: true },
    { name: 'Work',          icon: 'ti-briefcase',        color: '#67e8f9', isDefault: true },
    { name: 'Entertainment', icon: 'ti-device-tv',        color: '#fb923c', isDefault: true },
    { name: 'Other',         icon: 'ti-folder',           color: '#9ca3af', isDefault: true },
];

async function seed() {
    console.log('Seeding default categories...');

    const existing = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.isDefault, true))
        .limit(1);

    if (existing.length > 0) {
        console.log('Default categories already exist — skipping seed.');
        process.exit(0);
        return;
    }

    await db.insert(categories).values(
        DEFAULT_CATEGORIES.map(c => ({ ...c, userId: null }))
    );

    console.log('Done!');
    process.exit(0);
}

seed();