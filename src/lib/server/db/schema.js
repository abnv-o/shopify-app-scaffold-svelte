import { pgTable, serial, integer, text, boolean, timestamp } from 'drizzle-orm/pg-core';

export const task = pgTable('task', {
	id: serial('id').primaryKey(),
	title: text('title').notNull(),
	priority: integer('priority').notNull().default(1)
});

export const sessions = pgTable('shopify_sessions', {
	id: text('id').primaryKey(),
	shop: text('shop').notNull(),
	state: text('state').notNull(),
	isOnline: boolean('is_online').notNull().default(false),
	scope: text('scope'),
	expires: timestamp('expires'),
	accessToken: text('access_token'),
	userId: text('user_id')
});
