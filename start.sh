#!/usr/bin/env bash
set -euo pipefail

SESSION="${1:-bastion-discord}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG="${2:-}"

if tmux has-session -t "$SESSION" 2>/dev/null; then
  echo "Session '$SESSION' already running. Attaching..."
  tmux attach-session -t "$SESSION"
  exit 0
fi

CMD="cd \"$DIR\" && npm start"
if [[ -n "$CONFIG" ]]; then
  CMD="cd \"$DIR\" && npm start -- --config \"$CONFIG\""
fi

tmux new-session -d -s "$SESSION" -x 220 -y 50 "bash -c '$CMD; echo; echo \"[exited — press any key]\"; read -n1'"
echo "Started '$SESSION'. To attach: tmux attach -t $SESSION"
