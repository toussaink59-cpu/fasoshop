// Les uploads de contenus privés restent fermés tant que le transfert vers le stockage
// n'a pas été validé. Une activation exige une valeur explicite, jamais une valeur truthy.
export function privateMediaUploadsEnabled() {
  return process.env.KIMOXA_PRIVATE_MEDIA_ENABLED === "true";
}
