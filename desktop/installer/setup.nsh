; Der Assistent unter Windows: Willkommen, Installation, Fertig. Installiert wird ohne Administratorrechte für den angemeldeten Nutzer.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER
  !define MUI_FINISHPAGE_TITLE "Fertig. Los geht's!"
  !define MUI_FINISHPAGE_TEXT "Der Belegritter ist installiert. Du findest ihn auf dem Desktop und im Startmenü."
  !define MUI_FINISHPAGE_RUN_TEXT "Belegritter jetzt starten"

  !macro customWelcomePage
    !define MUI_WELCOMEPAGE_TITLE "Willkommen beim Belegritter"
    !define MUI_WELCOMEPAGE_TEXT "Gleich hilft er dir mit deinen Belegen in Lexware Office.$\r$\n$\r$\nKlick auf „Weiter“, um ihn zu installieren. Das dauert nur einen Moment."
    !insertmacro MUI_PAGE_WELCOME
  !macroend
!endif
