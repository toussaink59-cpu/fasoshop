# Comptes de test non vérifiés — environnement Preview uniquement

Ce mécanisme permet de tester les espaces acheteur et vendeur avec des comptes de démonstration dont l'adresse e-mail n'est pas confirmée. Il ne modifie jamais users.email_verified_at et ne désactive pas la vérification d'e-mail pour les autres utilisateurs.

## Conditions cumulatives

L'accès n'est accordé que si les quatre conditions suivantes sont réunies :

1. Le déploiement s'exécute avec VERCEL_ENV=preview.
2. KIMOXA_PREVIEW_TEST_ACCOUNTS_ENABLED=1.
3. KIMOXA_PREVIEW_TEST_ACCOUNT_EMAILS contient exactement l'adresse du compte à autoriser (plusieurs adresses séparées par des virgules).
4. KIMOXA_PREVIEW_TEST_BRANCH_ID correspond exactement à current_setting('neon.branch_id', true) renvoyé par la base connectée.

Le contrôle se fait à chaque lecture de session et dans le contrôle de session interne du proxy. Si la variable, la liste, l'identifiant de branche ou l'accès à l'information de branche manque, le comportement normal s'applique : l'utilisateur non vérifié reste bloqué.

## Configuration pour la prévisualisation

Dans les variables d'environnement Preview uniquement du projet Vercel :

- KIMOXA_PREVIEW_TEST_ACCOUNTS_ENABLED=1
- KIMOXA_PREVIEW_TEST_ACCOUNT_EMAILS=adresse-acheteur-test@exemple.test,adresse-vendeur-test@exemple.test,adresse-admin-test@exemple.test
- KIMOXA_PREVIEW_TEST_BRANCH_ID=br-... (identifiant exact de la branche Neon réservée à la prévisualisation)

La variable DATABASE_URL de Preview doit pointer vers cette même branche Neon non-production. Vercel fournit lui-même VERCEL_ENV ; ne pas créer ni remplacer cette variable manuellement.

Ne jamais activer ce mécanisme dans l'environnement Production. Même si les variables sont copiées par erreur, le code refuse l'exception lorsque VERCEL_ENV vaut production. Ne configure pas non plus une branche Neon de production comme branche Preview : le garde-fou compare l'identifiant réel de la connexion à l'identifiant de test déclaré.

## Résultat attendu

- Les trois adresses explicitement listées peuvent accéder aux espaces protégés depuis la Preview isolée, sans confirmer l'e-mail.
- Leur champ email_verified_at reste nul : le compte n'est pas présenté comme ayant réellement prouvé la propriété de l'adresse.
- Un compte non listé reste bloqué jusqu'à la confirmation habituelle.
- La production conserve intégralement la vérification d'e-mail obligatoire.

Cette configuration n'est pas ajoutée au dépôt et aucune adresse personnelle n'est enregistrée dans le code. Elle doit être renseignée dans les variables Vercel Preview après identification de la branche Neon de test.
