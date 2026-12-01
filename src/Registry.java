import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.Base64;

/** Database access for user registration. Connection settings come from environment variables. */
public final class Registry {
    private final String url = env("DB_URL", "jdbc:mysql://localhost:3306/registrs");
    private final String user = env("DB_USER", "regs");
    private final String pass = env("DB_PASSWORD", "");

    private static String env(String name, String fallback) {
        String v = System.getenv(name);
        return v == null || v.isEmpty() ? fallback : v;
    }

    /** Inserts a new user; throws SQLException if the username is taken or the DB is unreachable. */
    public void register(String username, char[] password) throws SQLException {
        if (username == null || username.isBlank()) throw new IllegalArgumentException("Vārds ir obligāts");
        if (password == null || password.length == 0) throw new IllegalArgumentException("Parole ir obligāta");
        try (Connection conn = DriverManager.getConnection(url, user, pass);
             PreparedStatement st = conn.prepareStatement(
                     "INSERT INTO users (username, password_hash) VALUES (?, ?)")) {
            st.setString(1, username.trim());
            st.setString(2, hash(password));
            st.executeUpdate();
        }
    }

    /** PBKDF2 hash stored as iterations:salt:hash (Base64). */
    static String hash(char[] password) {
        try {
            byte[] salt = new byte[16];
            new SecureRandom().nextBytes(salt);
            int iterations = 210_000;
            PBEKeySpec spec = new PBEKeySpec(password, salt, iterations, 256);
            byte[] h = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            spec.clearPassword();
            Base64.Encoder b64 = Base64.getEncoder();
            return iterations + ":" + b64.encodeToString(salt) + ":" + b64.encodeToString(h);
        } catch (Exception e) {
            throw new IllegalStateException("Password hashing unavailable", e);
        }
    }
}
