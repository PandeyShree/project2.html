// Dev mailer: prints emails to the console. Swap the body for nodemailer/SES/SendGrid in production.
module.exports = async ({ to, subject, text }) => {
  console.log(`\n--- EMAIL to ${to} ---\n${subject}\n${text}\n----------------------\n`);
};
