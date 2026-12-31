#!/usr/bin/env bash
# Gera uma PNG por prancha do manual e as PNGs do logo (Chrome headless, sem servidor), quatro por vez.
cd "$(dirname "$0")"
CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
PERFIS="$(mktemp -d)"
trap 'rm -rf "$PERFIS"' EXIT
foto() { # destino largura altura endereço
  # Cada Chrome usa um perfil próprio: com o mesmo perfil, dois ao mesmo tempo não funcionam.
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --no-first-run \
    --user-data-dir="$(cygpath -w "$PERFIS/$(basename "$1")")" --default-background-color=00000000 \
    --window-size="$2,$3" --virtual-time-budget=6000 \
    --screenshot="$(cygpath -w "$PWD/$1")" "$4" >/dev/null 2>&1
  echo "$1"
}
NOMES=(capa plataforma icp tendencias logo logo-usos cores tipografia grafismos voz social produto papelaria personagens-pessoas personagens-animais)
BASE="file:///$(cygpath -m "$PWD")"
for i in "${!NOMES[@]}"; do
  n=$((i+1))
  foto "$(printf "imagens/%02d-%s.png" "$n" "${NOMES[$i]}")" 1600 1000 "$BASE/manual.html#$n" &
  (( n % 4 == 0 )) && wait
done
foto logo/sartelia-horizontal.png 784 240 "$BASE/logo/sartelia-horizontal.svg" &
wait
