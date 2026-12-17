# Zero Point

## Run on your computer
1. Copy your env file into this folder and rename it to `.env` (it needs `MONGODB_URI`).
2. `npm install`, then `npm start` (Node 22).
3. Site: http://localhost:3000 · Admin: http://localhost:3000/admin (ID `admin`, password `admin123`)

## Deploy
1. Push this folder to GitHub (`.env` is ignored by `.gitignore`).
2. Vercel → Add New Project → import the repo.
3. Project Settings → Environment Variables: `MONGODB_URI` and `JWT_SECRET` (any long random text). Deploy.
4. MongoDB Atlas → Network Access → allow `0.0.0.0/0`.
5. Log in to the admin panel and change the password (Users tab).
