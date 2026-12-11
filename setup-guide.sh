edit https://riso-board.dvynsh.workers.dev/ in cors
setupscript below
=================

sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

sudo apt-get update && sudo apt-get install -y curl git debian-keyring debian-archive-keyring apt-transport-https
curl -fsSL https://deb.nodesource.com/setup_26.x | sudo -E bash -
sudo apt-get install -y nodejs

sudo apt-get update && sudo apt-get install -y caddy

scp -i /home/dvynsh/Downloads/riso-board-t4gu.pem -r '/home/dvynsh/Documents/Learning/Dev Space/Collaborative Whiteboard/server/'* admin@65.0.92.16:/home/admin/riso-board/

-----
sudo tee /etc/systemd/system/nodeapp.service > /dev/null <<'EOF'
[Unit]
Description=Node.js Web App
After=network.target

[Service]
Type=simple
User=admin
WorkingDirectory=/home/admin/riso-board
ExecStart=/usr/bin/node dist/index.js
Restart=on-failure
Environment=NODE_ENV=production
Environment=PORT=5000

[Install]
WantedBy=multi-user.target
EOF
-----

sudo systemctl daemon-reload
sudo systemctl enable --now nodeapp
sudo systemctl status nodeapp


caddy
-----
sudo tee /etc/caddy/Caddyfile > /dev/null <<'EOF'
https://riso-board-be.duckdns.org {
    reverse_proxy localhost:5000
    log {
        output file /var/log/caddy/access.log
    }
}
EOF
-----

sudo mkdir -p /var/log/caddy
sudo chown -R caddy:caddy /var/log/caddy
sudo systemctl reload caddy
