; Blanc Player's NSIS include (build/player.config.cjs nsis.include). It
; replaces build/installer.nsh, Blanc's Default Programs and Open With
; registration: Player is never a browser and handles no file type, so it
; writes nothing beyond electron-builder's own install and uninstall entries.
!macro customInstall
!macroend

!macro customUnInstall
!macroend
