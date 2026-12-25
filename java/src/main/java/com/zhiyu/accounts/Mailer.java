package com.zhiyu.accounts;

import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;

import java.util.Properties;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * 邮件通道（password-recovery 组 2）：阿里云 DirectMail 的 SMTP 出口，465 端口 SSL。
 *
 * <p>四条凭据（host/port/user/pass）任一为空即 <b>失能</b>：{@link #enabled()} 返回 false，
 * {@link #send} 直接返回 false，不建连接、不碰磁盘、不抛异常。因此本机模式（默认全空）
 * 与引入邮件前的行为逐字节一致——邮件只是找回的可选叠加通道，备用码通道不依赖它。
 *
 * <p>失败一律静默（只记一条不含任何敏感信息的中文日志）：找回密码的响应不取决于邮件是否送达，
 * 攻击者无法靠“发送失败”区分用户名是否存在，正常用户也不会因为一封邮件卡在门外。
 *
 * <p>铁律：口令、备用码、重置令牌与其哈希都不得写进日志，收件地址同样按个人信息对待，不落日志。
 */
public class Mailer {

    /** 发件人默认值（DirectMail 上验证过的域名账号）。 */
    public static final String DEFAULT_FROM = "noreply@zhiyuxingzhou.online";
    /** 连接/读写超时（design.md 决策 2：10 秒）。 */
    public static final int TIMEOUT_MILLIS = 10_000;

    private static final Logger LOG = Logger.getLogger(Mailer.class.getName());

    /** 只有凭据齐全才建；失能时保持 null，杜绝“配了一半”导致的启动期连接尝试。 */
    private final JavaMailSenderImpl sender;
    private final String from;
    private final boolean enabled;

    /**
     * 参数按原样字符串给出（与环境变量一一对应），端口非数字也按“未配置”处理——
     * 配错的凭据应当让邮件入口安静消失，而不是让服务起不来。
     */
    public Mailer(String host, String port, String user, String pass, String from) {
        this.from = blank(from) ? DEFAULT_FROM : from.trim();
        int number = parsePort(port);
        if (blank(host) || number <= 0 || blank(user) || blank(pass)) {
            this.sender = null;
            this.enabled = false;
            return;
        }
        JavaMailSenderImpl mail = new JavaMailSenderImpl();
        mail.setHost(host.trim());
        mail.setPort(number);
        mail.setUsername(user.trim());
        mail.setPassword(pass.trim());
        mail.setDefaultEncoding("UTF-8");
        // 465 = 隐式 SSL（DirectMail 的 SMTPS 端口）；协议名 smtps 让 JavaMail 走 SSL 套接字。
        Properties props = mail.getJavaMailProperties();
        props.put("mail.transport.protocol", "smtps");
        props.put("mail.smtps.auth", "true");
        props.put("mail.smtps.ssl.enable", "true");
        props.put("mail.smtps.connectiontimeout", String.valueOf(TIMEOUT_MILLIS));
        props.put("mail.smtps.timeout", String.valueOf(TIMEOUT_MILLIS));
        props.put("mail.smtps.writetimeout", String.valueOf(TIMEOUT_MILLIS));
        this.sender = mail;
        this.enabled = true;
    }

    /** 邮件通道是否可用（决定 /api/auth/forgot 是否开门、me 是否报 mail:true）。 */
    public boolean enabled() {
        return enabled;
    }

    /** 发件地址（仅用于日志与信封，不含凭据）。 */
    public String from() {
        return from;
    }

    /**
     * 发一封 HTML 邮件。成功返回 true；失能、收件人为空或任何发送异常都返回 false，
     * 且异常不外抛——找回流程对邮件只要求“尽力送达”。
     */
    public boolean send(String to, String subject, String html) {
        if (!enabled || blank(to)) {
            return false;
        }
        try {
            MimeMessage message = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, false, "UTF-8");
            helper.setFrom(from);
            helper.setTo(to.trim());
            helper.setSubject(subject == null ? "" : subject);
            helper.setText(html == null ? "" : html, true);
            sender.send(message);
            return true;
        } catch (Exception failure) {
            // 不打印收件人、不打印异常里的服务器凭据细节（JavaMail 的异常文案会带 host，够用即可）
            LOG.log(Level.WARNING, "密码重置邮件发送失败，找回流程照常完成。");
            return false;
        }
    }

    private static int parsePort(String port) {
        if (blank(port)) {
            return -1;
        }
        try {
            return Integer.parseInt(port.trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
