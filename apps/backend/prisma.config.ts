import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// `prisma generate` (postinstall) não conecta ao banco e roda em builds sem
// DATABASE_URL. Comandos de banco (`db push`, `migrate`, `studio`) exigem a
// variável e falham ao conectar caso ela não esteja definida.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
