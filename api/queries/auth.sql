-- name: find_user_by_email
SELECT google_sub FROM users WHERE email = $1;

-- name: save_google_user
INSERT INTO users (google_sub, email, name, picture, created_at, last_login_at)
VALUES ($1, $2, $3, $4, NOW(), NOW())
ON CONFLICT (google_sub) DO UPDATE SET
    email = EXCLUDED.email,
    name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
    picture = COALESCE(NULLIF(EXCLUDED.picture, ''), users.picture),
    last_login_at = NOW()
RETURNING id, name, picture;
