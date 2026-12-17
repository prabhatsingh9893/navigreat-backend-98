const nodemailer = require("nodemailer");

const sendEmail = async ({ to, subject, text, html, passwordReset = false }) => {
    if (passwordReset && process.env.RESEND_API_KEY) {
        try {
            const response = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                redirect: 'error',
                signal: AbortSignal.timeout(15000),
                headers: {
                    Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    from: 'NaviGreat <' + (process.env.RESET_FROM_EMAIL || 'no-reply@navigreat98.me') + '>',
                    to: [to], subject, text, html
                })
            });
            if (!response.ok) {
                console.warn('Reset email rejected, HTTP', response.status);
                return false;
            }
            const result = await response.json();
            return typeof result.id === 'string' && result.id.length > 0;
        } catch {
            console.warn('Reset email provider unavailable');
            return false;
        }
    }
    if (passwordReset && process.env.RENDER === 'true') return false;
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
        console.warn("⚠️ Email Skipping: EMAIL_USER or EMAIL_PASS not set in .env");
        return;
    }

    try {
        const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS,
            },
        });

        await transporter.sendMail({
            from: `"NaviGreat" <${process.env.EMAIL_USER}>`,
            to,
            subject,
            text,
            html: html || text,
        });

        console.log("📧 Email sent successfully to:", to);
        return true;
    } catch (error) {
        console.error("❌ Email Sending Failed:", error);
        return false;
    }
};

module.exports = sendEmail;
