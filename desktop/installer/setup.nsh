; Der Assistent unter Windows: Willkommen, Installation, Fertig. Installiert wird ohne Administratorrechte für den angemeldeten Nutzer.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!ifndef BUILD_UNINSTALLER
  !define MUI_FINISHPAGE_TITLE "Fertig. Los geht’s!"
  !define MUI_FINISHPAGE_TEXT "Der Belegritter ist installiert. Du findest ihn auf dem Desktop und im Startmenü."
  !define MUI_FINISHPAGE_RUN_TEXT "Belegritter jetzt starten"

  !macro customWelcomePage
    !define MUI_WELCOMEPAGE_TITLE "Willkommen beim Belegritter"
    !define MUI_WELCOMEPAGE_TEXT "Gleich hilft er dir mit deinen Belegen in Lexware Office.$\r$\n$\r$\nKlick auf „Weiter“, um ihn zu installieren. Das dauert nur einen Moment."
    !insertmacro MUI_PAGE_WELCOME
  !macroend

  !macro customPageAfterChangeDir
    !define MUI_PAGE_HEADER_TEXT "Der Belegritter zieht ein"
    !define MUI_PAGE_HEADER_SUBTEXT "Einen Moment bitte, gleich ist er startklar."
    !define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Fertig"
    !define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "Der Belegritter ist installiert."
  !macroend
!else
  !define MUI_FINISHPAGE_TITLE "Der Belegritter ist entfernt"
  !define MUI_FINISHPAGE_TEXT "In Lexware Office bleibt alles, wie es ist."

  !macro customUnWelcomePage
    !define MUI_WELCOMEPAGE_TITLE "Belegritter entfernen"
    !define MUI_WELCOMEPAGE_TEXT "Beende den Belegritter bitte vorher. Klick dann auf „Weiter“, um ihn von diesem Rechner zu entfernen."
    !insertmacro MUI_UNPAGE_WELCOME
  !macroend
!endif
