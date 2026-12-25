# <сторона pilot|main> <папка> <none|pair|all|old> <moves 0|1> <mode> <n> <бот> <герои> <зерно>. Готовые забеги не повторяет.
R=${R:-$PWD}; O=$R/runs/$2/$9.json; mkdir -p $R/runs/$2; [ -s $O ] && exit 0
ONLY=0; SECS=900; [ $5 = lunch ] && SECS=600
case $3 in none) W=-; ONLY=1;; pair) W=stormcallerHold,stormcallerSnap; ONLY=1;; all) W=stormcallerHold,stormcallerPet,stormcallerArrow,stormcallerSnap,stormcallerFarewell,stormcallerThird;; old) W=stormcallerLeap,stormcallerCloud,stormcallerTroika,stormcallerRelay,stormcallerRain,stormcallerQueue;; esac
APP=$R/$1/app MODE=$5 K0=$9 SIM_MOVES=$4 SIM_NEAR=85 SIM_ONLY=$ONLY SIM_WANT=$W SIM_WANT_SEATS=1 \
nice -n 15 node --single-threaded-gc --random-seed=$9 $R/pilot/pm/run-sim-ghost.mjs $6 1 $7 $SECS $8 > $O.tmp 2> $O.err && mv $O.tmp $O || echo "FAIL $*"
