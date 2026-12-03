// Remove everything the end-to-end runs created: orders first (restoring the stock they decremented), then the throwaway customers.
import { readFileSync } from 'node:fs';

const env = readFileSync('.env.local', 'utf8');
const url = /^SUPABASE_URL=(.+)$/m.exec(env)[1].trim();
const key = /^SUPABASE_SERVICE_ROLE_KEY=(.+)$/m.exec(env)[1].trim();
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

const get = async path => (await fetch(`${url}/rest/v1${path}`, { headers })).json();
const patch = async (path, body) => fetch(`${url}/rest/v1${path}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
const del = async path => fetch(`${url}/rest/v1${path}`, { method: 'DELETE', headers });

const customers = await get('/customers?select=id,email&email=like.e2e.shopper.*');
console.log('test customers:', customers.length);

let ordersRemoved = 0;
let stockRestored = 0;

for (const customer of customers) {
  const orders = await get(`/orders?select=id,number&customer_id=eq.${customer.id}`);
  for (const order of orders) {
    const lines = await get(`/order_items?select=variant_id,quantity&order_id=eq.${order.id}`);
    for (const line of lines) {
      const [variant] = await get(`/product_variants?select=id,stock&id=eq.${line.variant_id}`);
      if (variant) {
        await patch(`/product_variants?id=eq.${variant.id}`, { stock: variant.stock + line.quantity });
        stockRestored += line.quantity;
      }
    }
    await del(`/orders?id=eq.${order.id}`);
    ordersRemoved += 1;
    console.log('  removed order', order.number, `(${lines.length} line(s))`);
  }
  await del(`/customers?id=eq.${customer.id}`);
}

const leftCustomers = await get('/customers?select=email&email=like.e2e.shopper.*');
console.log(`orders removed: ${ordersRemoved} | stock restored: ${stockRestored} units`);
console.log('test customers left:', leftCustomers.length);
