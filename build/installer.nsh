!macro customInit
  ; закрываем программу перед установкой, иначе NSIS покажет «не удалось закрыть»
  nsExec::Exec 'taskkill /F /IM "Tarkov Map Enhanced.exe" /T'
!macroend
