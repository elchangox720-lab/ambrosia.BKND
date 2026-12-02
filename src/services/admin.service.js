import User from '../models/User.js';

export async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    console.warn(
      'ADMIN_EMAIL y ADMIN_PASSWORD no están configurados; no se creó un administrador.'
    );
    return;
  }

  if (password.length < 8) {
    console.warn('ADMIN_PASSWORD debe tener al menos 8 caracteres.');
    return;
  }

  const existing = await User.findOne({ email }).select('+password');

  if (existing) {
    const samePassword = await existing.comparePassword(password);

    if (!samePassword) {
      existing.password = password;
      await existing.save();
      console.log(`Contraseña de administrador actualizada: ${email}`);
    }

    return;
  }

  await User.create({
    name: process.env.ADMIN_NAME?.trim() || 'Administrador',
    email,
    password,
    role: 'admin',
    active: true,
  });

  console.log(`Administrador creado: ${email}`);
}
