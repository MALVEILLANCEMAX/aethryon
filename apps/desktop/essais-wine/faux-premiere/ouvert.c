/* Faux « Adobe Premiere Pro.exe » qui RESTE OUVERT (essai Wine de SmartCut : refus de la bascule quand Premiere Pro
   tourne). Rien d'Adobe : il dort jusqu'à ce que l'essai le termine (taskkill). */
#include <windows.h>
int main(void) {
    Sleep(600000);
    return 0;
}
