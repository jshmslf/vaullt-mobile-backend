import { pgTable, uuid, varchar, text, timestamp, boolean, integer, pgEnum } from 'drizzle-orm/pg-core';

// USERS

export const users = pgTable('users', {
    id:         uuid('id').primaryKey().defaultRandom(),
    publicId:   varchar('public_id', {length: 11}).unique().notNull(),
    email:      varchar('email', { length: 255 }).unique().notNull(),
    username:   varchar('username', { length: 50}).unique().notNull(),
    firstName:  varchar('first_name', { length: 100 }).notNull(),
    middleName: varchar('middle_name', { length: 100 }),
    surname:    varchar('surname', { length: 100 }).notNull(),
    avatarUrl:  text('avatar_url'),
    masterHash: text('master_hash').notNull(),
    appPinHash: text('app_pin_hash').notNull(),
    createdAt:  timestamp('created_at').defaultNow(),
    updatedAt:  timestamp('updated_at').defaultNow()
});

// CATEGORIES

export const categories = pgTable('categories', {
    id:         uuid('id').primaryKey().defaultRandom(),
    userId:     uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    name:       varchar('name', { length: 100 }).notNull(),
    icon:       varchar('icon', { length: 50 }),
    color:      varchar('color', { length: 20 }),
    isDefault:  boolean('is_default').default(false),
    createdAt:  timestamp('created_at').defaultNow(),
})

// VAULT ENTRIES

export const vaultEntries = pgTable('vault_entries', {
    id:             uuid('id').primaryKey().defaultRandom(),
    userId:         uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    categoryId:     uuid('category_id').references(() => categories.id, { onDelete: 'cascade' }),
    name:           varchar('name', { length: 266 }).notNull(),
    websiteUrl:     text('website_url'),
    notes:          text('notes'),
    isFavorite:     boolean('is_favorite').default(false),
    logoDomain:     text('logo_domain'),
    lastChangedAt:  timestamp('last_changed_at').defaultNow(),
    createdAt:      timestamp('created_at').defaultNow(),
    updatedAt:      timestamp('updated_at').defaultNow(),
})

// VAULT CREDENTIALS
export const vaultCredentials = pgTable('vault_credentials', {
    id:              uuid('id').primaryKey().defaultRandom(),
    entryId:         uuid('entry_id').references(() => vaultEntries.id, { onDelete: 'cascade' }).notNull(),
    userId:          uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    credLabel:       text('cred_label'),
    credType:        varchar('cred_type', { length: 20 }).default('password'),
    credIdentifiers: text('cred_identifiers'),
    credUsername:    text('cred_username'),
    credEmail:       text('cred_email'),
    encryptedSecret: text('encrypted_secret').notNull(),
    iv:              text('iv').notNull(),
    createdAt:       timestamp('created_at').defaultNow(),
    updatedAt:       timestamp('updated_at').defaultNow(),
})

// PASSWORD HISTORY

export const passwordHistory = pgTable('password_history', {
    id: uuid('id').primaryKey().defaultRandom(),
    entryId: uuid('entry_id').references(() => vaultEntries.id, { onDelete: 'cascade' }).notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    encryptedSecret: text('encrypted_secret').notNull(),
    iv:             text('iv').notNull(),
    changedAt: timestamp('changed_at').defaultNow(),
})