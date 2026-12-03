import javax.swing.*;
import java.awt.*;
import java.awt.event.ActionEvent;
import java.awt.event.ActionListener;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.PreparedStatement;

public class Main {
    public static void main(String[] args) {

        JFrame frame = new JFrame();
        JPanel panel = new JPanel();

        frame.setTitle("Reģistrs");
        frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
        frame.setSize(250, 250);
        frame.setResizable(false);
        frame.setVisible(true);
        frame.add(panel);

        panel.setLayout(null);


        JLabel virsraksts = new JLabel("Ir laiks piereģistrēties");
        virsraksts.setBounds(40, 20, 150, 25);
        panel.add(virsraksts);
        virsraksts.setBackground(Color.GRAY);


        JLabel username = new JLabel("Vārds");
        username.setBounds(30, 50, 80, 25);
        panel.add(username);


        JLabel passsword = new JLabel("Parole");
        passsword.setBounds(30, 75, 80, 25);
        panel.add(passsword);

        JTextField vardsTextField = new JTextField();
        vardsTextField.setBounds(110, 50, 80,25);
        panel.add(vardsTextField);
        vardsTextField.setVisible(true);
        vardsTextField.setBackground(Color.lightGray);


        JPasswordField paroleTextField = new JPasswordField();
        paroleTextField.setBounds(110, 75, 80, 25);
        panel.add(paroleTextField);
        paroleTextField.setVisible(true);
        paroleTextField.setBackground(Color.lightGray);


        JButton btn = new JButton("Aiziet");
        btn.setBounds(65, 150, 80, 25);
        panel.add(btn);
        btn.setBackground(Color.green);

        JLabel paldies = new JLabel("");
        paldies.setBounds(20, 185, 200, 25);
        panel.add(paldies);


        btn.addActionListener(new ActionListener() {
            @Override
            public void actionPerformed(ActionEvent actionEvent) {

                String vards = vardsTextField.getText().trim();
                String password = new String(paroleTextField.getPassword());

                if (vards.isEmpty() || password.isEmpty()) {
                    paldies.setForeground(Color.RED);
                    paldies.setText("Aizpildi visus laukus");
                    return;
                }

                    try {
                        String DB = "jdbc:mysql://localhost:3306/registrs";
                        String USER = "root";
                        String PASS = "Kirzaka112";
                        Connection conn = DriverManager.getConnection(DB, USER, PASS);
                        PreparedStatement stmt = conn.prepareStatement(
                                "INSERT INTO users (username, password) VALUES (?, ?)");
                        stmt.setString(1, vards);
                        stmt.setString(2, password);
                        stmt.executeUpdate();
                        conn.close();

                        paldies.setForeground(new Color(0, 128, 0));
                        paldies.setText("Paldies");
                        vardsTextField.setText("");
                        paroleTextField.setText("");

                    }

                    catch (SQLException e) {

                        e.printStackTrace();
                        paldies.setForeground(Color.RED);
                        paldies.setText("Kļūda saglabājot");

                    }
                }





            })

        ;}

        }






