import javax.swing.*;
import java.awt.*;
import java.sql.SQLException;
import java.util.Arrays;

/**
 * Registration form ("Reģistrs").
 * GUI:      java -cp out:lib/* Main
 * Headless: java -cp out:lib/* Main --register <username> <password>
 */
public class Main {
    public static void main(String[] args) {
        if (args.length == 3 && args[0].equals("--register")) {
            try {
                new Registry().register(args[1], args[2].toCharArray());
                System.out.println("Registered " + args[1]);
            } catch (SQLException | IllegalArgumentException e) {
                System.err.println("Registration failed: " + e.getMessage());
                System.exit(1);
            }
            return;
        }
        if (GraphicsEnvironment.isHeadless()) {
            System.err.println("No display. Use: Main --register <username> <password>");
            System.exit(2);
        }
        SwingUtilities.invokeLater(Main::showForm);
    }

    private static void showForm() {
        JFrame frame = new JFrame("Reģistrs");
        frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        frame.setSize(260, 230);
        frame.setResizable(false);

        JPanel panel = new JPanel(null);
        frame.add(panel);

        JLabel title = new JLabel("Ir laiks piereģistrēties");
        title.setBounds(40, 20, 180, 25);
        panel.add(title);

        JLabel userLabel = new JLabel("Vārds");
        userLabel.setBounds(30, 55, 80, 25);
        panel.add(userLabel);
        JTextField userField = new JTextField();
        userField.setBounds(110, 55, 110, 25);
        panel.add(userField);

        JLabel passLabel = new JLabel("Parole");
        passLabel.setBounds(30, 85, 80, 25);
        panel.add(passLabel);
        JPasswordField passField = new JPasswordField();
        passField.setBounds(110, 85, 110, 25);
        panel.add(passField);

        JLabel status = new JLabel(" ");
        status.setBounds(30, 160, 200, 25);
        panel.add(status);

        JButton btn = new JButton("Aiziet");
        btn.setBounds(80, 125, 90, 25);
        panel.add(btn);
        btn.addActionListener(e -> {
            char[] pw = passField.getPassword();
            try {
                new Registry().register(userField.getText(), pw);
                status.setText("Paldies!");
                passField.setText("");
            } catch (SQLException | IllegalArgumentException ex) {
                status.setText("Kļūda: " + ex.getMessage());
            } finally {
                Arrays.fill(pw, '\0');
            }
        });

        frame.setVisible(true);
    }
}
