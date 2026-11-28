# Movacar — Website + Booking Platform (PWA)

Sales website and booking app for at-home car washing, in a single project: company website, step-by-step booking, customer area, staff dashboard and an area for independent partners (marketplace model).

## Features

- **Sales website** presenting the service
- **Step-by-step booking**, no account needed before booking
- **Customer area**: upcoming washes, real-time status, history, registered cars
- **Staff dashboard**: schedule, customers, finance, partners, settings
- **Partner area** (marketplace model for independent washers)
- **Live wash tracking**, with before/after photos and notifications at each step
- **Product inventory control**, with an automatic shopping list
- **Recurring monthly plans**, billed through Mercado Pago
- **PWA**: installable as an app, with light and dark themes

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite (SSR + prerendering) |
| Backend / Database | Supabase (Postgres, Auth, RLS, Storage) |
| Payments | Mercado Pago (recurring subscriptions) |
| Deploy | Vercel |

## Project structure

```
src/            website, customer app, staff dashboard and partner area
public/         static assets and PWA
supabase/       versioned schema and security policies (RLS)
scripts/        build utilities (prerendering)
```

## Running locally

Requirements: Node.js 18+ and a [Supabase](https://supabase.com) project.

```bash
npm install
npm run dev
```

| Command | Description |
|---|---|
| `npm run dev` | development server |
| `npm run rede` | development server reachable on the local network |
| `npm run build` | production build (client + SSR + prerendering) |
| `npm run preview` | preview the production build |

## Security

Access control is enforced with Row Level Security directly in Postgres. Service photos (before/after) are kept in storage that only the customer who booked and the staff can access.

## License

Distributed under the MIT License. See [LICENSE](./LICENSE).

---

Built by **Eduardo Kevin** (oeduardokvn) · [Portfolio](https://oeduardokvn.vercel.app) · [GitHub](https://github.com/oeduardokevin) · [LinkedIn](https://www.linkedin.com/in/eduardo-kevin/)
