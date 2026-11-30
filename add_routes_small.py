import os

out = "/data/user/0/com.vscodroid/files/home/StudyOS/server.ts"

with open(out, "r") as f:
    content = f.read()

# Just add the health check route (smallest)
route = "/* Health check */\napp.get('/api/health', (req, res) => { res.json({ status: 'ok', aiConfigured: !!aiConfiguration, provider: aiConfiguration?.provider || null, model: aiConfiguration?.model || null, time: new Date().toISOString() }); });\n"

with open(out, "w") as f:
    f.write(content + route)

print("Added health check route only")