import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { Client } from 'pg';
import { databaseClientConfig } from './db-client-config.mjs';

const projectRoot = path.resolve(import.meta.dirname, '..');
const databasePassword = process.env.SUPABASE_DB_PASSWORD;
const storeSlug = process.env.SEED_STORE_SLUG?.trim();
const businessId = process.env.SEED_BUSINESS_ID?.trim();
const configuredTarget = Number(process.env.SEED_TARGET_COUNT ?? '20');
const targetCount =
  Number.isInteger(configuredTarget) && configuredTarget > 0 ? configuredTarget : 20;

if (!process.env.SUPABASE_DB_URL?.trim() && !databasePassword) {
  console.error(
    'Missing database access. Load the database password and run:\n' +
      '  . .\\scripts\\load-supabase-db-password.ps1\n' +
      '  npm run seed:storefront-products',
  );
  process.exit(1);
}

async function resolveProjectRef() {
  if (process.env.SUPABASE_PROJECT_REF) {
    return process.env.SUPABASE_PROJECT_REF.trim();
  }
  return (await readFile(path.join(projectRoot, 'supabase', '.temp', 'project-ref'), 'utf8')).trim();
}

const projectRef = await resolveProjectRef();
const db = new Client(
  databaseClientConfig({
    applicationName: 'orderflow-ai-seed-storefront-products',
    projectRef,
    password: databasePassword,
  }),
);

const demoCategories = [
  {
    name: 'Demo Electronics',
    description: 'Demo catalogue items for storefront setup.',
    sortOrder: 0,
  },
  {
    name: 'Demo Home',
    description: 'Demo catalogue items for storefront setup.',
    sortOrder: 1,
  },
  {
    name: 'Demo Fashion',
    description: 'Demo catalogue items for storefront setup.',
    sortOrder: 2,
  },
  {
    name: 'Demo Beauty',
    description: 'Demo catalogue items for storefront setup.',
    sortOrder: 3,
  },
  {
    name: 'Demo Groceries',
    description: 'Demo catalogue items for storefront setup.',
    sortOrder: 4,
  },
];

const demoProducts = [
  ['Demo Wireless Mouse', 'Demo catalogue item for storefront preview.', 'Demo Electronics', 3500],
  ['Demo Desk Lamp', 'Demo catalogue item for storefront preview.', 'Demo Home', 6800],
  ['Demo Cotton T-Shirt', 'Demo catalogue item for storefront preview.', 'Demo Fashion', 5200],
  ['Demo Face Cream', 'Demo catalogue item for storefront preview.', 'Demo Beauty', 4500],
  ['Demo Cooking Oil', 'Demo catalogue item for storefront preview.', 'Demo Groceries', 3100],
  ['Demo Bluetooth Speaker', 'Demo catalogue item for storefront preview.', 'Demo Electronics', 12500],
  ['Demo Storage Basket', 'Demo catalogue item for storefront preview.', 'Demo Home', 4200],
  ['Demo Ankara Scarf', 'Demo catalogue item for storefront preview.', 'Demo Fashion', 6100],
  ['Demo Hand Soap', 'Demo catalogue item for storefront preview.', 'Demo Beauty', 2400],
  ['Demo Rice Pack', 'Demo catalogue item for storefront preview.', 'Demo Groceries', 7800],
  ['Demo Phone Charger', 'Demo catalogue item for storefront preview.', 'Demo Electronics', 4100],
  ['Demo Throw Pillow', 'Demo catalogue item for storefront preview.', 'Demo Home', 3900],
  ['Demo Leather Belt', 'Demo catalogue item for storefront preview.', 'Demo Fashion', 5600],
  ['Demo Hair Oil', 'Demo catalogue item for storefront preview.', 'Demo Beauty', 3300],
  ['Demo Sugar Pack', 'Demo catalogue item for storefront preview.', 'Demo Groceries', 2900],
  ['Demo Power Bank', 'Demo catalogue item for storefront preview.', 'Demo Electronics', 14800],
  ['Demo Wall Clock', 'Demo catalogue item for storefront preview.', 'Demo Home', 7200],
  ['Demo Sneakers', 'Demo catalogue item for storefront preview.', 'Demo Fashion', 15500],
  ['Demo Body Lotion', 'Demo catalogue item for storefront preview.', 'Demo Beauty', 4800],
  ['Demo Tea Pack', 'Demo catalogue item for storefront preview.', 'Demo Groceries', 2600],
  ['Demo USB Hub', 'Demo catalogue item for storefront preview.', 'Demo Electronics', 6300],
  ['Demo Bed Sheet', 'Demo catalogue item for storefront preview.', 'Demo Home', 9800],
  ['Demo Denim Jeans', 'Demo catalogue item for storefront preview.', 'Demo Fashion', 11200],
  ['Demo Lip Balm', 'Demo catalogue item for storefront preview.', 'Demo Beauty', 1800],
];

async function listStores() {
  const { rows } = await db.query(
    `select
       s.slug,
       s.name,
       s.status,
       (
         select count(*)::int
         from public.products p
         where p.business_id = s.business_id
           and p.status = 'active'
           and p.storefront_visible
       ) as visible_products
     from public.stores s
     order by s.name`,
  );

  console.error('Set SEED_STORE_SLUG to one of these stores:');
  for (const row of rows) {
    console.error(`  ${row.slug} | ${row.name} | ${row.status} | ${row.visible_products} visible`);
  }
}

async function resolveStore() {
  if (businessId) {
    const { rows } = await db.query(
      `select s.id, s.slug, s.name, s.status, s.business_id
       from public.stores s
       where s.business_id = $1`,
      [businessId],
    );
    if (!rows[0]) {
      throw new Error(`No store found for SEED_BUSINESS_ID=${businessId}`);
    }
    return rows[0];
  }

  const { rows } = await db.query(
    `select s.id, s.slug, s.name, s.status, s.business_id
     from public.stores s
     where s.slug = $1`,
    [storeSlug],
  );
  if (!rows[0]) {
    throw new Error(`No store found for SEED_STORE_SLUG=${storeSlug}`);
  }
  return rows[0];
}

async function visibleCount(targetBusinessId) {
  const { rows } = await db.query(
    `select count(*)::int as count
     from public.products
     where business_id = $1
       and status = 'active'
       and storefront_visible`,
    [targetBusinessId],
  );
  return rows[0].count;
}

async function ensureCategory(targetBusinessId, category) {
  const inserted = await db.query(
    `insert into public.categories (business_id, name, description, sort_order)
     select $1, $2, $3, $4
     where not exists (
       select 1
       from public.categories
       where business_id = $1
         and lower(btrim(name)) = lower(btrim($2))
     )
     returning id`,
    [targetBusinessId, category.name, category.description, category.sortOrder],
  );
  if (inserted.rows[0]) return inserted.rows[0].id;

  const { rows } = await db.query(
    `select id
     from public.categories
     where business_id = $1
       and lower(btrim(name)) = lower(btrim($2))`,
    [targetBusinessId, category.name],
  );
  return rows[0].id;
}

async function existingSkus(targetBusinessId) {
  const { rows } = await db.query(
    `select upper(btrim(sku)) as sku
     from public.products
     where business_id = $1
       and sku is not null`,
    [targetBusinessId],
  );
  return new Set(rows.map((row) => row.sku));
}

function demoProductAt(index) {
  const [name, description, categoryName, price] = demoProducts[index % demoProducts.length];
  const setNumber = Math.floor(index / demoProducts.length) + 1;
  return {
    name: setNumber === 1 ? name : `${name} ${setNumber}`,
    description,
    categoryName,
    price,
    sku: `DEMO-${String(index + 1).padStart(3, '0')}`,
  };
}

async function main() {
  await db.connect();
  try {
    if (!storeSlug && !businessId) {
      await listStores();
      process.exitCode = 1;
      return;
    }

    await db.query('begin');
    try {
      await db.query('select pg_advisory_xact_lock(hashtext($1))', [
        `orderflow-seed-storefront-${businessId ?? storeSlug}`,
      ]);

      const store = await resolveStore();
      if (store.status !== 'active') {
        throw new Error(`Store ${store.slug} is ${store.status}. Activate it before seeding.`);
      }

      const before = await visibleCount(store.business_id);
      if (before >= targetCount) {
        await db.query('commit');
        console.log(
          `${store.slug} already has ${before} visible products; target is ${targetCount}. No changes made.`,
        );
        return;
      }

      const needed = targetCount - before;
      const categoryIds = new Map();
      for (const category of demoCategories) {
        categoryIds.set(category.name, await ensureCategory(store.business_id, category));
      }

      const usedSkus = await existingSkus(store.business_id);
      let created = 0;
      let index = 0;
      while (created < needed && index < needed * 2 + demoProducts.length) {
        const item = demoProductAt(index);
        index += 1;
        if (usedSkus.has(item.sku)) continue;

        await db.query(
          `insert into public.products (
             business_id,
             category_id,
             name,
             description,
             status,
             sku,
             price,
             storefront_visible
           )
           values ($1, $2, $3, $4, 'active', $5, $6, true)`,
          [
            store.business_id,
            categoryIds.get(item.categoryName),
            item.name,
            item.description,
            item.sku,
            item.price,
          ],
        );
        usedSkus.add(item.sku);
        created += 1;
      }

      const after = await visibleCount(store.business_id);
      await db.query('commit');
      console.log(`Seeded ${created} demo product(s) into ${store.slug}.`);
      console.log(`Visible products: ${before} -> ${after} (target ${targetCount}).`);
      if (after < targetCount) {
        console.warn(`Only ${after} visible products exist. Add more demo items or raise the target.`);
      }
    } catch (error) {
      await db.query('rollback').catch(() => {});
      throw error;
    }
  } finally {
    await db.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
