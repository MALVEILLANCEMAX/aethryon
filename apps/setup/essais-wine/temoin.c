/* SEULEMENT POUR LES ESSAIS SOUS WINE, jamais livré. Tient la place d'aethryon-desktop.exe (sans WebView2, le vrai
   n'ouvre aucune fenêtre) : note son lancement (heure en ms, version, processus, arguments), l'arrivée de sa fenêtre et
   sa fin dans %LOCALAPPDATA%\AETHRYON-temoin.log. Comme le vrai, il crée la fenêtre cachée de son instance unique, puis
   une fenêtre visible (1,5 s plus tard). Il vit jusqu'à ce qu'on l'arrête (alors, pas de ligne « fin »).
     --duree <ms>             se ferme tout seul : ancien AETHRYON Desktop qui a lancé le setup, puis se ferme
     --verrouiller <fichier>  garde un fichier ouvert sans partage, sans fenêtre ni journal : antivirus */
#include <windows.h>
#include <stdio.h>

static void noter(const wchar_t *quoi) {
    wchar_t chemin[MAX_PATH];
    GetEnvironmentVariableW(L"LOCALAPPDATA", chemin, MAX_PATH - 40);
    wcscat(chemin, L"\\AETHRYON-temoin.log");
    FILE *f = _wfopen(chemin, L"ab");
    if (!f) return;
    FILETIME t;
    GetSystemTimeAsFileTime(&t);
    unsigned long long ms = ((((unsigned long long)t.dwHighDateTime << 32) | t.dwLowDateTime) - 116444736000000000ULL) / 10000ULL;
    char u[2048];
    WideCharToMultiByte(CP_UTF8, 0, quoi, -1, u, sizeof u, NULL, NULL);
    fprintf(f, "%llu %s %lu %s\n", ms, VERSION, GetCurrentProcessId(), u);
    fclose(f);
}

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR ligne, int montrer) {
    int n;
    wchar_t **a = CommandLineToArgvW(GetCommandLineW(), &n);
    DWORD duree = INFINITE;
    for (int i = 1; i + 1 < n; i++) {
        if (!wcscmp(a[i], L"--duree")) duree = wcstoul(a[i + 1], NULL, 10);
        if (!wcscmp(a[i], L"--verrouiller")) {
            HANDLE f = CreateFileW(a[i + 1], GENERIC_READ, 0, NULL, OPEN_EXISTING, 0, NULL);
            Sleep(f == INVALID_HANDLE_VALUE ? 0 : INFINITE);
            return 1;
        }
    }
    wchar_t debut[2000];
    _snwprintf(debut, 1999, L"debut %ls", ligne);
    noter(debut);
    WNDCLASSW c = {.lpfnWndProc = DefWindowProcW, .hInstance = h, .lpszClassName = L"fr.aethryon.desktop-sic"};
    RegisterClassW(&c);
    CreateWindowW(c.lpszClassName, L"fr.aethryon.desktop-siw", 0, 0, 0, 0, 0, NULL, NULL, h, NULL);
    c.lpszClassName = L"temoin";
    RegisterClassW(&c);
    DWORD depart = GetTickCount();
    int vue = 0;
    while (GetTickCount() - depart < duree) {
        MSG m;
        while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
        if (!vue && GetTickCount() - depart > 1500) {
            CreateWindowW(L"temoin", L"AETHRYON", WS_POPUP | WS_VISIBLE, 40, 40, 1120, 760, NULL, NULL, h, NULL);
            noter(L"fenetre");
            vue = 1;
        }
        Sleep(20);
    }
    noter(L"fin");
    return 0;
}
