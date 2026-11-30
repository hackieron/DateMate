#!/bin/sh
# Starts everything in the free-hosting container (Dockerfile.render).
set -e
cd /var/www/html

php artisan config:cache

# Logs whether picture uploads can reach their storage. A failure doesn't stop the server.
php artisan uploads:check || echo "WARNING: the uploads check failed (see above). Picture uploads will fail until it passes."

# Logs whether street routing (OpenRouteService) works. A failure doesn't stop the server.
php artisan routing:check || echo "WARNING: the routing check failed (see above). Plan maps will use straight lines."
php artisan migrate --force

# Live updates, restarted if they ever stop.
(while true; do su -s /bin/sh www-data -c 'php artisan reverb:start --host=127.0.0.1 --port=8080'; sleep 2; done) &

# A queue worker only when the queue isn't "sync" (nothing in the app is queued today).
if [ "${QUEUE_CONNECTION:-sync}" != "sync" ]; then
    (while true; do su -s /bin/sh www-data -c 'php artisan queue:work --sleep=10 --tries=3 --max-time=3600'; sleep 2; done) &
fi

php-fpm -D
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
