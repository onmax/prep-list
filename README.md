# Prep List

Mobile-first checklist app for restaurant prep work. Single persistent list with PIN protection.

## Setup

```bash
pnpm install
cp .env.example .env  # Set NUXT_PIN_CODE and NUXT_SESSION_PASSWORD
pnpm dev
```

## Features

- PIN checked on the server, 24h session
- Single editable prep list
- Check items, click Save to persist
- Strikethrough for completed items
- Mobile-first Nuxt UI design

## Drawers

12 predefined drawers: Freezer, Tuna Tartar, Cheese, Tiramisu, Grilled Leak, Beef Tartar, Pumpkin, Potatoes, Truffle Pasta, Padrons, Bolognese, Cold Section

## Deploy

Set `NUXT_PIN_CODE` (six digits) and `NUXT_SESSION_PASSWORD` (32 characters or more) as Worker secrets, never in `wrangler.jsonc`.
