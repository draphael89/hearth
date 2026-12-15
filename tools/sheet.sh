#!/bin/zsh
# tools/sheet.sh out.jpg cols a.jpg b.jpg ...   contact sheet
out=$1; cols=$2; shift 2; n=$#; in=(); f=""; i=0; for x in "$@"; do in+=(-i "$x"); f+="[$i:v]scale=${W:-960}:-2,setsar=1[v$i];"; i=$((i+1)); done
l=""; s=""; rows=$(( (n+cols-1)/cols )); for ((k=0;k<n;k++)); do s+="[v$k]"; c=$((k%cols)); r=$((k/cols)); x=0; y=0; px=""; for ((a=0;a<c;a++)); do px+="${px:++}w0"; done; py=""; for ((a=0;a<r;a++)); do py+="${py:++}h0"; done; l+="${l:+|}${px:-0}_${py:-0}"; done
if [ $n -eq 1 ]; then ffmpeg -v error -y "${in[@]}" -vf "scale=${W:-960}:-2" -q:v 3 $out; else ffmpeg -v error -y "${in[@]}" -filter_complex "${f}${s}xstack=inputs=${n}:layout=${l}:fill=black" -q:v 3 $out; fi
