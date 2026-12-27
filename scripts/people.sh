#!/bin/zsh
# Makes everybody who stands or sits in the gym (art/scenes/humans.py). About 4 minutes. Then: npm run art -- gym --crew, and npm run art -- gym
cd "${0:a:h}/.."; B=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
mk() { local f=$1; shift; $B -b --factory-startup -P art/scenes/humans.py -- --make $PWD/art/renders/people-$f.blend "$@" | grep -E 'made|Error|line '; }
R=0.17/0.022/0.032 D=0.034/0.036/0.042 N=0.030/0.055/0.16
mk a driver_1,41,stand,pad,tee,$R driver_2,52,stand,pad,hoodie,$D driver_3,75,stand,hang,tee,$R player_1,63,stand,hang,tee,$D referee_1,18,stand,tablet,stripe &
mk b driver_4,31,stand,pad,tee,$N driver_5,26,stand,pad,hoodie,$D driver_6,66,stand,hang,long,$N player_2,87,stand,hang,tee,$D referee_2,27,stand,hang,stripe &
mk c $(for i in {1..13}; do echo sit_$i,$((100 + i * 7)),sit,,,,plain; done) &
mk d $(for i in {14..22}; do echo sit_$i,$((100 + i * 7)),sit,,,,plain; done) $(for i in {1..6}; do echo stand_$i,$((300 + i * 11)),stand,,,,plain; done) &
wait
