# Welcome to your Lovable project

## Project info

**URL**: https://lovable.dev/projects/6a24d4c2-74cf-4b23-bff8-4d5e21024c0c

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/6a24d4c2-74cf-4b23-bff8-4d5e21024c0c) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/6a24d4c2-74cf-4b23-bff8-4d5e21024c0c) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)

## Database migrations
1. Have the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) installed.
2. [Login to the Supabase CLI](https://supabase.com/docs/reference/cli/supabase-login) if not logged in.
3. `cd ./supabase`
4. Run `supabase link` and select the relevant Supabase project instance. Enter the database password (just reset it on the Supabase dashboard if you forgot it)
5. Run `supabase migration list` to see which migrations haven't been applied to the remote yet
6. To apply migrations, run `supabase migration up --linked`

**IMPORTANT**: Migrations include cron jobs. There are hardcoded URLs that point to the original Supabase instance that the project was created with. If applying migrations to a new Supabase instance, be sure to go into Integrations -> Cron -> Jobs in the Supabase dashboard and change the URLs in the "Command" fields. 
