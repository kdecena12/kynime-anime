export async function onRequest(context) {
    const { request, env } = context;
    const url = new URL(request.url);
    const method = request.method;

    // Handle CORS preflight security checks
    if (method === "OPTIONS") {
        return new Response(null, {
            headers: {
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
            },
        });
    }

    // API Route: Get User Profile Data
    if (method === "GET") {
        const username = url.searchParams.get("username");
        if (!username) return new Response("Missing username", { status: 400 });

        // Fetch user object straight from Cloudflare's global edge database
        const userData = await env.KYNIME_DB.get(`user:${username.toLowerCase()}`);
        return new Response(userData || JSON.stringify({ watchlist: [], favorites: [], notes: {} }), {
            headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
        });
    }

    // API Route: Save/Sync/Reset User Profile Data
    if (method === "POST") {
        try {
            const body = await request.json();
            const { username, password, securityAnswer, watchlist, favorites, notes, action } = body;

            if (!username) return new Response("Missing username", { status: 400 });

            const key = `user:${username.toLowerCase()}`;
            const existingUserRaw = await env.KYNIME_DB.get(key);
            
            // Scenario A: User is trying to reset a forgotten password
            if (action === "reset_password") {
                if (!existingUserRaw) {
                    return new Response(JSON.stringify({ error: "User not found" }), { 
                        status: 404, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } 
                    });
                }
                const existingUser = JSON.parse(existingUserRaw);
                
                // Case-insensitive verification check on the security phrase answer
                if (!existingUser.securityAnswer || existingUser.securityAnswer.toLowerCase() !== securityAnswer.toLowerCase()) {
                    return new Response(JSON.stringify({ error: "Incorrect security phrase answer" }), { 
                        status: 401, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } 
                    });
                }

                // Answer is correct! Overwrite with the newly provided password string
                existingUser.password = password;
                await env.KYNIME_DB.put(key, JSON.stringify(existingUser));
                return new Response(JSON.stringify({ success: true }), {
                    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
                });
            }

            // Scenario B: Standard profile creation or item-list synchronization sync
            let userProfile = { 
                password, 
                securityAnswer: securityAnswer || (existingUserRaw ? JSON.parse(existingUserRaw).securityAnswer : ""),
                watchlist: watchlist || [], 
                favorites: favorites || [], 
                notes: notes || {} 
            };

            if (existingUserRaw && action !== "signup") {
                const existingUser = JSON.parse(existingUserRaw);
                // Standard password validation barrier for normal lists syncing
                if (existingUser.password && existingUser.password !== password) {
                    return new Response(JSON.stringify({ error: "Password mismatch" }), { 
                        status: 401, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } 
                    });
                }
            }

            // Lock changes globally across Cloudflare edges
            await env.KYNIME_DB.put(key, JSON.stringify(userProfile));
            return new Response(JSON.stringify({ success: true }), {
                headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
            });
        } catch (err) {
            return new Response(JSON.stringify({ error: err.message }), { status: 500 });
        }
    }

    return new Response("Method not allowed", { status: 405 });
}