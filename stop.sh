#!/bin/bash
# Stop all bastion-discord related tmux sessions

echo "Stopping bastion-discord processes..."

# Kill node processes first so the shell inside tmux exits cleanly
pkill -f "node.*bastion" 2>/dev/null
pkill -f "npm.*start" 2>/dev/null

# Kill the tmux session directly
tmux kill-session -t "bastion-discord" 2>/dev/null && echo "Killed tmux session: bastion-discord"

# Wait until the session is fully gone before returning
for i in $(seq 1 10); do
  tmux has-session -t "bastion-discord" 2>/dev/null || break
  sleep 0.2
done

echo "Done."
