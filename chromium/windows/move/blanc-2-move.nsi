; Moves someone from Blanc 1 (the Electron app) to Blanc 2 on Windows. Blanc 1
; downloads this program, starts it and quits. Built by build.mjs, which gives
; every ${NAME} below; checked by chromium/tests/windows-move.mjs.
;
; In this order, so a stop at any point leaves a working Blanc:
;   1. close Blanc 1
;   2. install Blanc 2 with its updater        fails: exit 2, Blanc 1 reopened
;   3. point links and shortcuts at Blanc 2    fails: exit 3, Blanc 1 stays
;   4. open Blanc 2, which imports from Blanc 1's data folder
;   5. remove Blanc 1's own files and entries, never its data
; Running it again finishes a move that was cut short. Exit 0: moved.
;
; Blanc 1's updater passes --updated /S --force-run. All three are ignored: the
; move takes a minute or so, and the person should see that something happens.

Unicode true
ManifestDPIAware true
RequestExecutionLevel user
!include LogicLib.nsh
!include FileFunc.nsh
!include WordFunc.nsh
!include WinMessages.nsh

Name "Blanc"
Caption "Blanc"
OutFile "${OUTPUT}"
Icon "${ICON}"
BrandingText " "
ShowInstDetails nevershow
AutoCloseWindow true
VIProductVersion "${VERSION}"
Page instfiles

; What electron-builder and build/installer.nsh wrote for Blanc 1. The id is
; electron-builder's for me.bnfy.bowser and never changes.
!define BLANC_1_ID "d1c6144d-fb14-5359-a6e8-f36e613cf0f4"
!define BLANC_1_ENTRY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${BLANC_1_ID}"
!define LINKS "Software\Classes\BlancURL"
!define PINS "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"

Var blanc1 ; Blanc 1's folder, or empty when it is gone already
Var blanc2 ; Blanc 2's program
Var own    ; a shortcut to Blanc 2, to copy over Blanc 1's
Var suffix ; what Chromium ends this person's names with: ".<code>", or empty

!macro LANGUAGE NAME FILE INSTALLING FAILED
  LoadLanguageFile "${NSISDIR}\Contrib\Language files\${FILE}.nlf"
  LangString installing ${LANG_${NAME}} "${INSTALLING}"
  LangString failed ${LANG_${NAME}} "${FAILED}"
  VIAddVersionKey /LANG=${LANG_${NAME}} "CompanyName" "Bananify Creative"
  VIAddVersionKey /LANG=${LANG_${NAME}} "ProductName" "Blanc"
  VIAddVersionKey /LANG=${LANG_${NAME}} "FileDescription" "Blanc"
  VIAddVersionKey /LANG=${LANG_${NAME}} "LegalCopyright" "Copyright 2026 Bananify Creative and The Chromium Authors. All rights reserved."
  VIAddVersionKey /LANG=${LANG_${NAME}} "FileVersion" "${VERSION}"
  VIAddVersionKey /LANG=${LANG_${NAME}} "ProductVersion" "${VERSION}"
!macroend
!insertmacro LANGUAGE ENGLISH English "Installing Blanc 2…" "Blanc 2 couldn’t be installed. Blanc keeps working as before."
!insertmacro LANGUAGE GERMAN German "Blanc 2 wird installiert …" "Blanc 2 konnte nicht installiert werden. Blanc funktioniert weiter wie bisher."
!insertmacro LANGUAGE SPANISH Spanish "Instalando Blanc 2…" "No se pudo instalar Blanc 2. Blanc sigue funcionando como antes."
!insertmacro LANGUAGE FRENCH French "Installation de Blanc 2…" "Impossible d’installer Blanc 2. Blanc continue de fonctionner comme avant."
!insertmacro LANGUAGE ITALIAN Italian "Installazione di Blanc 2…" "Impossibile installare Blanc 2. Blanc continua a funzionare come prima."
!insertmacro LANGUAGE PORTUGUESEBR PortugueseBR "Instalando o Blanc 2…" "Não foi possível instalar o Blanc 2. O Blanc continua funcionando como antes."

; Steps and codes only: no addresses, folders or names of people.
!macro Log TEXT
  FileOpen $9 "$TEMP\blanc-2-move.log" a
  FileSeek $9 0 END
  FileWrite $9 "${TEXT}$\r$\n"
  FileClose $9
!macroend
!define Log "!insertmacro Log"

Function .onInit
  SetSilent normal
  SetRegView 64
  SetShellVarContext current
  ; Clicking twice in Blanc 1 starts this twice; the first one does the work.
  System::Call 'kernel32::CreateMutex(p 0, i 1, t "Blanc-2-Move") p .r1 ?e'
  Pop $0
  ${If} $0 = 183 ; ERROR_ALREADY_EXISTS
    SetErrorLevel 0
    Quit
  ${EndIf}
FunctionEnd

; $0 is 1 while a program still runs from Blanc 1's folder: Windows keeps the
; file of a running program from being opened for writing.
Function blanc1Runs
  StrCpy $0 0
  ${If} $blanc1 != ""
  ${AndIf} ${FileExists} "$blanc1\Blanc.exe"
    ClearErrors
    FileOpen $1 "$blanc1\Blanc.exe" a
    ${If} ${Errors}
      StrCpy $0 1
    ${Else}
      FileClose $1
    ${EndIf}
  ${EndIf}
FunctionEnd

; As Blanc 1's own updates do (customCheckAppRunning in build/installer.nsh):
; two seconds to quit by itself, then ask, then stop it. A page that asks
; "Leave site?" would otherwise hold the move forever. $0 is 1 if it still runs.
Function closeBlanc1
  StrCpy $R1 0
  ${Do}
    Call blanc1Runs
    ${If} $0 = 0
      Return
    ${EndIf}
    ${If} $R1 >= 8
      StrCpy $2 "-Force"
      ${If} $R1 = 8
        StrCpy $2 ""
      ${EndIf}
      System::Call 'kernel32::SetEnvironmentVariable(t "BLANC_1", t "$blanc1\")'
      nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$env:BLANC_1, 'OrdinalIgnoreCase') } | ForEach-Object { Stop-Process -Id $$_.ProcessId $2 -ErrorAction SilentlyContinue }"`
      Pop $3
      ${If} $3 != 0 ; PowerShell is missing or not allowed
        nsExec::Exec `"$SYSDIR\cmd.exe" /C taskkill /F /IM Blanc.exe /FI "USERNAME eq %USERNAME%"`
        Pop $3
      ${EndIf}
      Sleep 750
    ${EndIf}
    Sleep 250
    IntOp $R1 $R1 + 1
  ${LoopUntil} $R1 > 23
  Call blanc1Runs
FunctionEnd

; $0 is 1 when Blanc 2 is installed, at this version or a newer one.
Function blanc2Installed
  StrCpy $0 0
  ReadRegStr $1 HKCU "${CLIENT_KEY}" "pv"
  ${If} $1 != ""
  ${AndIf} ${FileExists} "$blanc2"
    ${VersionCompare} "$1" "${VERSION}" $2
    ${If} $2 != 2
      StrCpy $0 1
    ${EndIf}
  ${EndIf}
FunctionEnd

; $4 is what the shortcut $3 opens, or empty.
Function shortcutTarget
  StrCpy $4 ""
  ${If} ${FileExists} "$3"
    System::Call 'ole32::CoCreateInstance(g "{00021401-0000-0000-C000-000000000046}", p 0, i 1, g "{000214F9-0000-0000-C000-000000000046}", *p .r1) i.r0' ; IShellLinkW
    ${If} $0 = 0
      System::Call '$1->0(g "{0000010b-0000-0000-C000-000000000046}", *p .r2) i.r0' ; IPersistFile
      ${If} $0 = 0
        System::Call '$2->5(w r3, i 0) i.r0' ; Load
        ${If} $0 = 0
          System::Call '$1->3(w .r4, i ${NSIS_MAX_STRLEN}, p 0, i 0) i.r0' ; GetPath
        ${EndIf}
        System::Call '$2->2()'
      ${EndIf}
      System::Call '$1->2()'
    ${EndIf}
  ${EndIf}
FunctionEnd

; Blanc 2's own Start menu shortcut, copied over one of Blanc 1's: that brings
; its program, icon and app id at once, so a pin and its window are one button.
; Both apps call theirs Blanc.lnk, so its name doesn't say whose it is: Blanc 1
; installed after Blanc 2 has written its own there. Then one is made.
Function findOwn
  StrCpy $own "$SMPROGRAMS\${APP_NAME}.lnk"
  StrCpy $3 $own
  Call shortcutTarget
  ${If} $4 == $blanc2
    Return
  ${EndIf}
  StrCpy $own "$PLUGINSDIR\own.lnk"
  CreateShortCut "$own" "$blanc2"
  WinShell::SetLnkAUMI "$own" "${APP_ID}$suffix"
FunctionEnd

; Chromium ends its app id, its ProgID and its browser entry alike, so the
; browser entry tells the rest.
Function findSuffix
  StrCpy $suffix ""
  StrLen $6 "${APP_NAME}."
  StrCpy $R2 0
  ${Do}
    EnumRegKey $5 HKCU "Software\Clients\StartMenuInternet" $R2
    ${If} $5 == ""
      ${ExitDo}
    ${EndIf}
    StrCpy $7 $5 $6
    ${If} $7 == "${APP_NAME}."
      StrCpy $5 $5 "" $6
      StrCpy $suffix ".$5"
      ${ExitDo}
    ${EndIf}
    IntOp $R2 $R2 + 1
  ${Loop}
FunctionEnd

; Windows asks which app opens a link once a new browser is installed, and the
; link is lost if that question is closed. Someone whose links Blanc 1 opened
; has answered it: Blanc 2 goes on the list of browsers Windows has asked about
; (owner, 2026-12-28). The list isn't documented. If Windows stops reading it,
; the question is back and nothing else changes.
!macro MarkSeen SCHEME
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\Shell\Associations\UrlAssociations\${SCHEME}\UserChoice" "ProgId"
  ${If} $0 == "BlancURL"
    StrCpy $1 "_${SCHEME}" ; "$suffix_" would name another variable
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\ApplicationAssociationToasts" "${PROG_ID}$suffix$1" 0
  ${EndIf}
!macroend

!macro GiveShortcut FILE
  StrCpy $3 "${FILE}"
  ${If} ${FileExists} "$3"
  ${AndIf} $3 != $own
    CopyFiles /SILENT "$own" "$3"
    System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x1005, w r3, p 0)' ; SHCNE_UPDATEITEM, SHCNF_PATHW | SHCNF_FLUSH
  ${EndIf}
!macroend

Section
  SetOutPath "$TEMP" ; a program's current folder can't be removed
  Delete "$TEMP\blanc-2-move.log"
  ${Log} "Moving to ${VERSION}"
  StrCpy $blanc2 "$LOCALAPPDATA\${FOLDER}\Application\chrome.exe"

  ; Blanc 1's folder is where its uninstaller is; InstallLocation is empty.
  StrCpy $blanc1 ""
  ReadRegStr $0 HKCU "${BLANC_1_ENTRY}" "UninstallString"
  StrCpy $1 $0 1
  ${If} $1 == '"'
    StrCpy $0 $0 "" 1
  ${EndIf}
  ${If} $0 != ""
    ${GetParent} "$0" $blanc1
  ${EndIf}

  InitPluginsDir
  SetDetailsPrint none
  File "/oname=$PLUGINSDIR\blanc.ico" "${ICON}"
  SpiderBanner::Show /MODERN /ICON "$PLUGINSDIR\blanc.ico"
  FindWindow $0 "#32770" "" $HWNDPARENT
  FindWindow $0 "#32770" "" $HWNDPARENT $0
  GetDlgItem $0 $0 1000
  SendMessage $0 ${WM_SETTEXT} 0 "STR:$(installing)"

  Call closeBlanc1
  ${If} $0 = 1
    ${Log} "Blanc 1 could not be closed"
    Goto failed
  ${EndIf}

  Call blanc2Installed
  ${If} $0 = 1
    ${Log} "Blanc 2 was installed already"
  ${Else}
    ; A disk that fills up here would stop this program on the spot, with
    ; Blanc 1 closed and nothing said.
    ${GetRoot} "$TEMP" $1
    ClearErrors
    ${DriveSpace} "$1\" "/D=F /S=M" $1
    ${IfNot} ${Errors}
    ${AndIf} $1 < ${MEGABYTES_NEEDED}
      ${Log} "Too little space: $1 MB"
      Goto failed
    ${EndIf}
    SetCompress off
    File "/oname=$PLUGINSDIR\Blanc-Offline-Setup.exe" "${SETUP}"
    SetCompress auto
    StrCpy $4 "not started"
    ClearErrors
    ExecWait '"$PLUGINSDIR\Blanc-Offline-Setup.exe" "--install=${TAG}" --silent' $4
    Delete "$PLUGINSDIR\Blanc-Offline-Setup.exe"
    ${Log} "Setup ended: $4"
    Call blanc2Installed
    ${If} $0 = 0
      Goto failed
    ${EndIf}
  ${EndIf}
  ${Log} "Installed"

  ; It may have been opened again meanwhile.
  Call closeBlanc1
  ${If} $0 = 1
    ${Log} "Blanc 1 was opened again and could not be closed"
    Goto kept
  ${EndIf}

  ; Windows keeps the default browser as "BlancURL", so what BlancURL starts is
  ; what opens links. Written as Chromium writes its own.
  ReadRegStr $0 HKCU "${LINKS}\shell\open\command" ""
  ${If} $0 != ""
    ClearErrors
    WriteRegStr HKCU "${LINKS}\shell\open\command" "" '"$blanc2" --single-argument %1'
    ${If} ${Errors}
      ${Log} "Links could not be handed over"
      Goto kept
    ${EndIf}
    WriteRegStr HKCU "${LINKS}\DefaultIcon" "" "$blanc2,0"
    WriteRegStr HKCU "${LINKS}\Application" "ApplicationIcon" "$blanc2,0"
  ${EndIf}
  Call findSuffix
  !insertmacro MarkSeen "http"
  !insertmacro MarkSeen "https"
  Call findOwn
  !insertmacro GiveShortcut "$SMPROGRAMS\Blanc.lnk"
  !insertmacro GiveShortcut "$DESKTOP\Blanc.lnk"
  !insertmacro GiveShortcut "${PINS}\Blanc.lnk"
  ${Log} "Handed over"

  SpiderBanner::Destroy
  HideWindow
  Exec '"$blanc2"'
  ${Log} "Opened"

  ${If} $blanc1 != ""
    !include "${BLANC_1_FILES}"
    Delete "$blanc1\Uninstall Blanc.exe"
    RMDir "$blanc1"
  ${EndIf}
  DeleteRegValue HKCU "Software\RegisteredApplications" "Blanc"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Blanc"
  DeleteRegKey HKCU "Software\Classes\BlancHTML"
  DeleteRegValue HKCU "Software\Classes\.htm\OpenWithProgids" "BlancHTML"
  DeleteRegValue HKCU "Software\Classes\.html\OpenWithProgids" "BlancHTML"
  DeleteRegValue HKCU "Software\Classes\.xht\OpenWithProgids" "BlancHTML"
  DeleteRegValue HKCU "Software\Classes\.xhtm\OpenWithProgids" "BlancHTML"
  DeleteRegValue HKCU "Software\Classes\.xhtml\OpenWithProgids" "BlancHTML"
  ; Blanc 1 takes the tab handoff link each time it starts. The stable Blanc 2
  ; owns it too (patch 0164), but registers it only when it is installed.
  ReadRegStr $0 HKCU "Software\Classes\blanc-import\shell\open\command" ""
  StrLen $1 '"$blanc1\'
  StrCpy $2 $0 $1
  ${If} $blanc1 != ""
  ${AndIf} $2 == '"$blanc1\'
    !ifdef TAKES_TAB_HANDOFF
      WriteRegStr HKCU "Software\Classes\blanc-import\shell\open\command" "" '"$blanc2" --single-argument %1'
    !else
      DeleteRegKey HKCU "Software\Classes\blanc-import"
    !endif
  ${EndIf}
  DeleteRegKey HKCU "Software\${BLANC_1_ID}"
  DeleteRegKey HKCU "${BLANC_1_ENTRY}" ; last: it is how a second run finds Blanc 1
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)' ; SHCNE_ASSOCCHANGED, SHCNF_FLUSH

  ; Blanc 1's downloads. This program is in there and can't remove itself while
  ; it runs, so a hidden command does, trying for about a minute.
  SetOutPath "$TEMP"
  RMDir /r "$LOCALAPPDATA\blanc-updater"
  ${If} ${FileExists} "$LOCALAPPDATA\blanc-updater\*.*"
    System::Call 'kernel32::SetEnvironmentVariable(t "BLANC_1_DOWNLOADS", t "$LOCALAPPDATA\blanc-updater")'
    ExecShell "" "$SYSDIR\cmd.exe" '/c for /l %i in (1,1,30) do if exist "%BLANC_1_DOWNLOADS%" (ping -n 3 127.0.0.1 >nul & rd /s /q "%BLANC_1_DOWNLOADS%")' SW_HIDE
  ${EndIf}
  ${Log} "Moved"
  SetErrorLevel 0
  Quit

  kept:
  SpiderBanner::Destroy
  HideWindow
  Exec '"$blanc2"'
  ${Log} "Opened; Blanc 1 stays"
  SetErrorLevel 3
  Quit

  failed:
  SpiderBanner::Destroy
  HideWindow
  ${If} ${FileExists} "$blanc1\Blanc.exe"
    Exec '"$blanc1\Blanc.exe"'
  ${EndIf}
  ${Log} "Not installed; Blanc 1 reopened"
  MessageBox MB_OK|MB_ICONEXCLAMATION|MB_SETFOREGROUND|MB_TOPMOST "$(failed)"
  SetErrorLevel 2
  Quit
SectionEnd
