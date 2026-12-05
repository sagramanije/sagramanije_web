This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Proposte degli organizzatori

1. Applica le migrazioni additive del modulo, conservate separatamente, al database MySQL prima di attivare il form. Le migrazioni creano le tabelle dedicate e consentono di conservare il programma con la proposta in revisione. Verifica che `sagre_pre_prod`, `sagre` e `attivita` usino un motore transazionale.
2. Configura su Vercel le variabili elencate in [`.env.example`](.env.example). Crea un widget Turnstile Managed autorizzato per `sagramanije.it`, una chiave pubblica Geoapify limitata per referrer e una chiave server per la ricerca indirizzi. Verifica su Resend il sottodominio usato per il mittente e controlla che MinIO sia configurato per salvare le locandine approvate. In produzione, aggiungi altre origini alla lista soltanto per ambienti di collaudo autorizzati.
3. In Vercel Firewall crea una regola Rate Limit per POST con percorso che inizia per `/api/organizzatori/`. Imposta 30 richieste per IP in 60 secondi e risposta 429. I limiti applicativi restano attivi anche fuori da Vercel.
4. Su GitHub Actions imposta il secret `EMAIL_ORGANIZZATORI_CRON_SECRET` con lo stesso valore di Vercel e la variabile `EMAIL_ORGANIZZATORI_CRON_ATTIVO=true`. Esegui una volta il workflow manualmente per controllare che raggiunga il sito. Il workflow ritenta gli invii ogni 15 minuti.
5. Imposta `ORGANIZZATORI_ATTIVO=true` e ridistribuisci il sito. Collauda un invio e i due esiti su bozze di prova con un indirizzo controllato dal team. Controlla in **Revisione bozze** le email in coda, inviate o da verificare. Per sospendere gli invii pubblici, reimposta l’interruttore a `false` e ridistribuisci. La pagina e il contatto via email restano disponibili.

Quando un’email figura come **da verificare**, controlla su Resend se il messaggio è stato accettato prima di ritentare manualmente. Le righe temporaneamente in coda e quelle da verificare contengono recapiti riservati.
