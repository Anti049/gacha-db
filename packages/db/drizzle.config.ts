// drizzle-kit reads this to diff schema.ts against the migrations folder.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({ dialect: 'sqlite', schema: './src/schema.ts', out: './migrations' });
