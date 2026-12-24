// R2 est gratuit jusqu'à 10 Go, photos, sauvegardes et aperçus de PR compris : on s'arrête avant, pour ne jamais rien payer.
export const maxTotalFileBytes = 8_000_000_000;
export const maxBackupBytes = 1_500_000_000;
export const maxPreviewFileBytes = 200_000_000;
// La base D1 gratuite s'arrête à 500 Mo pour tout le monde : les nouveaux arbres sont refusés avant la fin,
// pour que ceux qui existent puissent encore être enregistrés.
export const maxDatabaseBytes = 400_000_000;
