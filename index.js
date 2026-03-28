const admin = require('firebase-admin');
const express = require('express');

let serviceAccount;

try {
    // 1. Local Testing Mode: Try to read the physical file on your laptop
    serviceAccount = require('./serviceAccountKey.json');
    console.log("Starting in LOCAL mode using physical key file.");
} catch (error) {
    // 2. Production Mode: If the file isn't there, use the Render environment variable
    console.log("Starting in PRODUCTION mode using environment variables.");
    serviceAccount = JSON.parse(process.env.FIREBASE_CREDENTIALS);
}

// Initialize Firebase
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  // Your specific database URL
  databaseURL: "https://civicconnectai-9d8b9-default-rtdb.firebaseio.com" 
});

const db = admin.database();
const issuesRef = db.ref('/issues');

// 2. Prevent the "Startup Notification Spam" problem
const startupTime = Date.now();
console.log(`Server started at ${startupTime}. Listening for new issues...`);

// 3. THE UPGRADED REALTIME LISTENER (High Priority Multicast)
issuesRef.on('child_added', (snapshot) => {
    const issue = snapshot.val();
    
    // Check if the issue has a timestamp AND if it happened AFTER the server booted
    if (issue.timestamp && issue.timestamp > startupTime) {
        console.log("New issue detected! Fetching device tokens...");

        // 🚨 Grab all users from the database to find their specific tokens 🚨
        db.ref('/users').once('value')
            .then(usersSnapshot => {
                const tokens = [];
                
                // Loop through every user and extract their FCM token
                usersSnapshot.forEach(userSnap => {
                    const userData = userSnap.val();
                    if (userData.fcmToken) {
                        tokens.push(userData.fcmToken);
                    }
                });

                if (tokens.length > 0) {
                    
                    // 🚨 THE UPGRADED ANDROID-OPTIMIZED PAYLOAD 🚨
                    const message = {
                        tokens: tokens,
                        notification: {
                            title: 'New Issue Reported! 🚨',
                            body: issue.title || "A new civic issue was reported in your area."
                        },
                        // This forces Android to wake up and use your specific UI channel!
                        android: {
                            priority: 'high',
                            notification: {
                                channelId: 'civic_connect_channel'
                            }
                        }
                    };

                    // Fire the high-priority direct blast
                    admin.messaging().sendEachForMulticast(message)
                    .then(response => {
                        console.log(`${response.successCount} messages sent successfully!`);
                        if (response.failureCount > 0) {
                            console.log(`${response.failureCount} messages failed to send.`);
                            // Print exactly WHY it failed in the terminal
                            response.responses.forEach((resp, idx) => {
                                if (!resp.success) {
                                    console.error(`Error for token[${idx}]:`, resp.error);
                                }
                            });
                        }
                    });
                } else {
                    console.log("No device tokens found in the database.");
                }
            })
            .catch(error => {
                console.error("Error fetching users:", error);
            });
    }
});

// 4. Create a dummy web server so Render doesn't shut us down
const app = express();
app.get('/', (req, res) => {
    res.send('CivicConnect Notification Engine is online and listening!');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Web server listening on port ${PORT}`);
});