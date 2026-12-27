# Job Agent web app

Accounts, profiles, job matching, email drafts, status tracking and "learn next".

## Run locally
    npm install
    $env:MONGODB_URI="your MongoDB connection string"
    $env:JWT_SECRET="a long random string"
    npm start
Open http://localhost:3000

## Deploy (Render + MongoDB Atlas)
1. Create a MongoDB Atlas cluster and copy its connection string.
2. In Render, choose New > Web Service and pick this repo.
3. Root directory `web`, build command `npm install`, start command `npm start`.
4. Add environment variables `MONGODB_URI`, `JWT_SECRET` and `NODE_ENV=production`.

## Email sending
Create a Brevo account, verify a sender address, create an API key, then set in Render:
`BREVO_API_KEY` and `MAIL_FROM` (the verified address).
Each user verifies their email, applications go only to hiring addresses found in the post, replies go to the user, and each user can send 10 a day.
