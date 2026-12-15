// app/api/auth/register/route.js
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import sql from "@/lib/db";
import { signToken, AUTH_COOKIE_NAME } from "@/lib/auth";
import { COUNTRIES } from "@/lib/countries";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { sendVerificationEmail } from "@/lib/emailVerification";
import { getRequiredLegalDocuments, hasRequiredLegalAcceptances } from "@/lib/legal/documents.mjs";
import { isSellerLegalType, isSellerActivityStatus, normalizeOptionalText } from "@/lib/private-media.mjs";

// POST /api/auth/register
// Inscription simple. La pièce d'identité du vendeur est soumise
// APRÈS connexion, depuis le dashboard (alerte ), puis validée par l'admin.
export async function POST(request) {
  try {
    // Limite par IP : empêche la création massive automatisée de comptes.
    const key = `register:${clientKey(request)}`;
    if (!(await rateLimit(key, { limit: 5, windowMs: 60_000 }))) {
      return NextResponse.json(
        { error: "Trop de tentatives. Réessayez dans une minute." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const {
      firstName, lastName, email, password, confirmPassword, phone, role,
      dateOfBirth, nationalityCode, countryOfResidenceCode, agreeTerms, acceptedDocuments,
      shopName, mainCategoryId, city,
      sellerLegalType, sellerActivityStatus, businessLegalName, businessAddress, regulatedActivity,
    } = body;

    if (!firstName?.trim() || !lastName?.trim() || !email || !phone?.trim()) {
      return NextResponse.json({ error: "Prénom, nom, email et téléphone sont requis." }, { status: 400 });
    }
    if (!password || !confirmPassword) {
      return NextResponse.json({ error: "Mot de passe et confirmation requis." }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Le mot de passe doit contenir au moins 8 caractères." }, { status: 400 });
    }
    // Politique renforcée : lettre + chiffre minimum
    const hasLetter = /[a-zA-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    if (!hasLetter || !hasNumber) {
      return NextResponse.json({ error: "Le mot de passe doit contenir au moins une lettre et un chiffre." }, { status: 400 });
    }
    // Rejet des mots de passe triviaux (top 20 français)
    const trivialPasswords = ["password", "12345678", "qwerty12", "abc12345", "azerty12", "password1", "123456789", "1234567890", "abcdefgh", "iloveyou"];
    if (trivialPasswords.includes(password.toLowerCase())) {
      return NextResponse.json({ error: "Ce mot de passe est trop faible. Choisissez un mot de passe plus complexe." }, { status: 400 });
    }
    if (password !== confirmPassword) {
      return NextResponse.json({ error: "Les deux mots de passe ne correspondent pas." }, { status: 400 });
    }
    if (!agreeTerms) {
      return NextResponse.json({ error: "Vous devez accepter les conditions d'utilisation." }, { status: 400 });
    }
    if (!nationalityCode || !COUNTRIES.find((c) => c.code === nationalityCode)) {
      return NextResponse.json({ error: "Nationalité invalide." }, { status: 400 });
    }
    if (!countryOfResidenceCode || !COUNTRIES.find((c) => c.code === countryOfResidenceCode)) {
      return NextResponse.json({ error: "Pays de résidence invalide." }, { status: 400 });
    }
    if (!dateOfBirth) {
      return NextResponse.json({ error: "Date de naissance requise." }, { status: 400 });
    }

 // Une adresse syntaxiquement valide reste non fiable jusqu'à confirmation.
    if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
    }

    // CORRECTION : normaliser l'email (trim + lowercase)
    // Évite les comptes dupliqués : "Jean@Example.com" === "jean@example.com"
    const cleanEmail = email.trim().toLowerCase();

    const birthDate = new Date(dateOfBirth);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
    if (age < 15) return NextResponse.json({ error: "Vous devez avoir au moins 15 ans pour vous inscrire." }, { status: 400 });
    if (age > 120) return NextResponse.json({ error: "Date de naissance invalide." }, { status: 400 });

    const finalRole = role === "vendor" ? "vendor" : "buyer";
    if (!hasRequiredLegalAcceptances(finalRole, acceptedDocuments)) {
      return NextResponse.json({ error: "Vous devez accepter les versions en vigueur des documents légaux requis pour votre inscription." }, { status: 400 });
    }

    if (finalRole === "vendor" && !shopName?.trim()) {
      return NextResponse.json({ error: "Le nom de la boutique est requis." }, { status: 400 });
    }
    if (finalRole === "vendor" && !isSellerLegalType(sellerLegalType)) {
      return NextResponse.json({ error: "Indiquez si la boutique appartient à une personne physique ou à une entreprise." }, { status: 400 });
    }
    if (finalRole === "vendor" && !isSellerActivityStatus(sellerActivityStatus)) {
      return NextResponse.json({ error: "Indiquez si votre activité de vente est professionnelle ou non professionnelle." }, { status: 400 });
    }
    const cleanBusinessLegalName = normalizeOptionalText(businessLegalName, 180);
    const cleanBusinessAddress = normalizeOptionalText(businessAddress, 300);
    if (finalRole === "vendor" && sellerLegalType === "company" && (!cleanBusinessLegalName || !cleanBusinessAddress)) {
      return NextResponse.json({ error: "La dénomination et l'adresse de l'entreprise sont requises." }, { status: 400 });
    }

 // CORRECTION : utiliser cleanEmail pour la vérification de doublon
    const existing = await sql`SELECT id FROM users WHERE email = ${cleanEmail}`;
    if (existing.length > 0) {
      return NextResponse.json({ error: "Un compte existe déjà avec cet email." }, { status: 409 });
    }

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
    const passwordHash = await bcrypt.hash(password, 10);

 // CORRECTION : utiliser cleanEmail dans l'INSERT
    // Compte, boutique et preuves d'acceptation sont créés atomiquement :
    // aucun compte ne doit exister sans les acceptations requises enregistrées.
    const requiredLegalDocuments = getRequiredLegalDocuments(finalRole);
    const user = await sql.begin(async (tx) => {
      const [createdUser] = await tx`
        INSERT INTO users (
          email, password_hash, full_name, first_name, last_name, phone, role,
          date_of_birth, nationality, country_of_residence
        )
        VALUES (
          ${cleanEmail}, ${passwordHash}, ${fullName}, ${firstName.trim()}, ${lastName.trim()}, ${phone.trim()}, ${finalRole},
          ${dateOfBirth}, ${nationalityCode}, ${countryOfResidenceCode}
        )
        RETURNING id, email, full_name, role
      `;

      if (finalRole === "vendor") {
        await tx`
          INSERT INTO shops (
            vendor_id, name, status, city, main_category_id,
            seller_legal_type, seller_activity_status, business_legal_name,
            business_address, regulated_activity, seller_profile_declared_at
          )
          VALUES (
            ${createdUser.id}, ${shopName.trim()}, 'pending', ${city?.trim() || null}, ${mainCategoryId || null},
            ${sellerLegalType}, ${sellerActivityStatus}, ${sellerLegalType === "company" ? cleanBusinessLegalName : null},
            ${sellerLegalType === "company" ? cleanBusinessAddress : null}, ${regulatedActivity === true}, NOW()
          )
        `;
      }

      for (const document of requiredLegalDocuments) {
        await tx`
          INSERT INTO legal_document_acceptances
            (user_id, document_key, document_version, acceptance_method)
          VALUES (${createdUser.id}, ${document.key}, ${document.version}, 'signup_checkbox')
        `;
      }

      return createdUser;
    });

    // Lien de confirmation d'e-mail (n'échoue jamais : un bandeau permet de le renvoyer).
    const verification = await sendVerificationEmail(user);

    const token = await signToken({ userId: user.id, role: user.role });
    const response = NextResponse.json({
      user,
      emailVerificationRequired: true,
      emailVerified: false,
      emailSent: verification.sent === true || (process.env.E2E_TEST_MODE === "1" && Boolean(verification.url)),
      ...(process.env.E2E_TEST_MODE === "1" && verification.url
        ? { verificationUrl: verification.url }
        : {}),
    }, { status: 201 });

    // Définir le cookie HTTP-only (NextResponse pour cohérence avec login)
    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7 jours
      path: "/",
    });

 // Audit log d'inscription réussie
    await sql`
      INSERT INTO security_audit_log (user_id, action, resource_type, resource_id, ip_address)
      VALUES (${user.id}, 'register_success', 'user', ${user.id}, ${clientKey(request)})
    `.catch(() => {});

    return response;
  } catch (err) {
    console.error("Erreur register:", err);
    return NextResponse.json({ error: "Erreur serveur lors de l'inscription." }, { status: 500 });
  }
}
