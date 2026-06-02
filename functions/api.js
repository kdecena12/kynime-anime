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
        if (!username) return new Response("Missing username in database query", { status: 400 });

        // Fetch user object straight from Cloudflare's global edge database
        const userData = await env.KYNEMA_DB.get(`user:${username.toLowerCase()}`);
        return new Response(userData || JSON.stringify({ watchlist: [], favorites: [], notes: {} }), {
            headers: { 
                "Content-Type": "application/json", 
                "Access-Control-Allow-Origin": "*" 
            }
        });
    }

    // API Route: Save/Sync/Reset User Profile Data
    if (method === "POST") {
        try {
            const body = await request.json();
            const { username, watchlist, favorites, notes } = body;

            if (!username) {
                return new Response(JSON.stringify({ error: "Missing sync user identifier" }), { 
                    status: 400, 
                    headers: { "Access-Control-Allow-Origin": "*" } 
                });
            }

            const key = `user:${username.toLowerCase()}`;

            let userProfile = { 
                watchlist: watchlist || [], 
                favorites: favorites || [], 
                notes: notes || {} 
            };

            // Lock changes globally across Cloudflare KV edge database nodes
            await env.KYNEMA_DB.put(key, JSON.stringify(userProfile));
            return new Response(JSON.stringify({ success: true }), {
                headers: { 
                    "Content-Type": "application/json", 
                    "Access-Control-Allow-Origin": "*" 
                }
            });
        } catch (err) {
            return new Response(JSON.stringify({ error: err.message }), { 
                status: 500,
                headers: { "Access-Control-Allow-Origin": "*" }
            });
        }
    }

    return new Response("Method not allowed", { status: 405 });
}