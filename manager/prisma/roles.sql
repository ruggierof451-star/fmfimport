-- Ruoli PostgreSQL separati per le due applicazioni. DA APPLICARE A MANO (e con password vere) dal proprietario del DB,
-- prima su un database di prova. Non viene eseguito da nessuna migrazione.
--
--   fmf_site     → usato dal sito. NON ha alcun accesso allo schema "manager": parla col gestionale solo via API firmata.
--   fmf_manager  → usato dal gestionale. Pieno accesso allo schema "manager"; SOLA LETTURA su alcune tabelle del sito
--                  (utenti per il login, prodotti per i collegamenti). Non può scrivere in "public".
--
-- CREATE ROLE fmf_site LOGIN PASSWORD '…';            -- (se non esiste già: oggi il sito usa l'utente proprietario)
-- CREATE ROLE fmf_manager LOGIN PASSWORD '…';
CREATE SCHEMA IF NOT EXISTS manager;  -- lo schema e le migrazioni appartengono a un ruolo di migrazione (proprietario), non al ruolo applicativo
GRANT USAGE ON SCHEMA manager TO fmf_manager;
REVOKE ALL ON SCHEMA manager FROM PUBLIC;
REVOKE ALL ON SCHEMA manager FROM fmf_site;
GRANT USAGE ON SCHEMA public TO fmf_manager;
GRANT SELECT ("id","email","passwordHash","role","name") ON public."User" TO fmf_manager;
GRANT SELECT ("id","name","slug","imageUrl","published","deletedAt","archived") ON public."Product" TO fmf_manager;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA manager TO fmf_manager;  -- solo DML: niente DDL, niente DROP del trigger
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA manager TO fmf_manager;
-- Per le tabelle create da migrazioni future (eseguite dal ruolo proprietario, es. fmf_migrator):
-- ALTER DEFAULT PRIVILEGES FOR ROLE fmf_migrator IN SCHEMA manager GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO fmf_manager;
-- ALTER DEFAULT PRIVILEGES FOR ROLE fmf_migrator IN SCHEMA manager GRANT USAGE, SELECT ON SEQUENCES TO fmf_manager;
