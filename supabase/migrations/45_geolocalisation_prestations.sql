-- D-AGROBUSINESS : Géolocalisation du pointage matériel sur le terrain
alter table prestations_materiel
  add column if not exists latitude numeric(10,6),
  add column if not exists longitude numeric(10,6),
  add column if not exists localisation_adresse text;

