// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyD0qiSLBztA-09VvcDBF8SEEa384Eb9vJU",
    authDomain: "unilink-app-d1042.firebaseapp.com",
    projectId: "unilink-app-d1042",
    storageBucket: "unilink-app-d1042.firebasestorage.app",
    messagingSenderId: "277073506615",
    appId: "1:277073506615:web:1451b2fae8bbc6d3716ab2",
    measurementId: "G-W4TV5G55CK"
};

// Initialize Firebase
let db;
let firebaseInitialized = false;

function initializeFirebase() {
    return new Promise((resolve, reject) => {
        try {
            if (typeof firebase === 'undefined') {
                reject(new Error('Firebase SDK not loaded. Please check your internet connection.'));
                return;
            }

            // Check if Firebase is already initialized
            if (!firebase.apps.length) {
                firebase.initializeApp(firebaseConfig);
                console.log('🔥 Firebase app initialized');
            } else {
                console.log('🔥 Firebase app already initialized, using existing instance');
            }
            
            db = firebase.firestore();
            firebaseInitialized = true;
            console.log('✅ Firebase Firestore initialized successfully');
            
            // Enable offline persistence with error handling
            db.enablePersistence().catch((err) => {
                console.warn('Firebase offline persistence error: ', err.code);
            });
            
            resolve(db);
        } catch (error) {
            console.error('❌ Firebase initialization error:', error);
            firebaseInitialized = false;
            reject(error);
        }
    });
}

// Global Variables
let currentUser = null;

// Initialize App
document.addEventListener('DOMContentLoaded', function() {
    console.log('🚀 UniLink App Initializing...');
    initializeApp();
});

function initializeApp() {
    setupLoginForm();
    setupModals();
    checkAutoLogin();
}

// ===== AUTHENTICATION SERVICE =====
const authService = {
    login: async function(username, password, role) {
        try {
            console.log('🔐 Attempting login for:', username, 'Role:', role);
            
            // Ensure Firebase is initialized
            if (!firebaseInitialized || !db) {
                console.log('🔄 Initializing Firebase...');
                await initializeFirebase();
            }
            
            if (!db) {
                throw new Error('Database not available. Please refresh the page and check your internet connection.');
            }
            
            // Query user from Firestore
            console.log('📡 Querying user from Firestore...');
            const usersRef = db.collection('users');
            const snapshot = await usersRef
                .where('username', '==', username)
                .where('password', '==', password)
                .where('role', '==', role)
                .get();

            if (!snapshot.empty) {
                const doc = snapshot.docs[0];
                currentUser = { 
                    id: doc.id, 
                    ...doc.data(),
                    uid: doc.id
                };
                
                console.log('✅ Login successful:', currentUser.name);
                
                // Save to localStorage for persistence
                localStorage.setItem('currentUser', JSON.stringify(currentUser));
                
                return currentUser;
            } else {
                console.log('❌ No matching user found');
                throw new Error('Invalid Register No. or DOB! Please check your credentials.');
            }
        } catch (error) {
            console.error('❌ Login error:', error);
            
            // Provide more user-friendly error messages
            if (error.message.includes('permission-denied')) {
                throw new Error('Database access denied. Please use migrate.html to set up the database first.');
            } else if (error.message.includes('network') || error.message.includes('offline')) {
                throw new Error('Network error. Please check your internet connection.');
            } else {
                throw error;
            }
        }
    },

    logout: function() {
        return new Promise((resolve) => {
            console.log('👋 Logging out user:', currentUser?.name);
            currentUser = null;
            localStorage.removeItem('currentUser');
            resolve();
        });
    }
};

// ===== DATABASE SERVICE =====
const databaseService = {
    // Always check if Firebase is initialized
    checkFirebase: async function() {
        if (!firebaseInitialized || !db) {
            try {
                await initializeFirebase();
            } catch (error) {
                throw new Error('Firebase not initialized. Please refresh the page and check your internet connection.');
            }
        }
        return true;
    },

    // Get all users (for HOD admin panel)
    getAllUsers: async function() {
        await this.checkFirebase();
        try {
            const snapshot = await db.collection('users').get();
            console.log(`📊 Retrieved ${snapshot.size} users from database`);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting users:', error);
            throw error;
        }
    },

    // Get users by role
    getUsersByRole: async function(role) {
        await this.checkFirebase();
        try {
            const snapshot = await db.collection('users')
                .where('role', '==', role)
                .get();
            console.log(`📊 Retrieved ${snapshot.size} ${role} users`);
            return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error('Error getting users by role:', error);
            return [];
        }
    },

    // Add new user (HOD function)
    addUser: async function(userData) {
        await this.checkFirebase();
        try {
            const docRef = await db.collection('users').add(userData);
            console.log('✅ User added with ID:', docRef.id);
            return docRef.id;
        } catch (error) {
            console.error('Error adding user:', error);
            throw error;
        }
    },

    // Update user
    updateUser: async function(userId, updates) {
        await this.checkFirebase();
        try {
            await db.collection('users').doc(userId).update(updates);
            console.log('✅ User updated:', userId);
            
            // Update current user if it's the same user
            if (currentUser && currentUser.id === userId) {
                currentUser = { ...currentUser, ...updates };
                localStorage.setItem('currentUser', JSON.stringify(currentUser));
            }
        } catch (error) {
            console.error('Error updating user:', error);
            throw error;
        }
    },

    // Delete user (HOD function)
    deleteUser: async function(userId) {
        await this.checkFirebase();
        try {
            await db.collection('users').doc(userId).delete();
            console.log('✅ User deleted:', userId);
        } catch (error) {
            console.error('Error deleting user:', error);
            throw error;
        }
    },

    // ===== MEETING SYSTEM =====
    createMeetingRequest: async function(meetingData) {
        await this.checkFirebase();
        try {
            const meetingWithTimestamp = {
                ...meetingData,
                status: 'pending',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };
            
            const docRef = await db.collection('meetings').add(meetingWithTimestamp);
            console.log('✅ Meeting request created:', docRef.id);
            
            // Create notification for staff
            await this.createNotification({
                type: 'meeting_request',
                meetingId: docRef.id,
                fromUserId: meetingData.from,
                fromUserName: meetingData.fromUserName,
                toUserId: meetingData.to,
                toUserName: meetingData.toUserName,
                message: `Meeting request from ${meetingData.fromUserName}: ${meetingData.purpose}`,
                read: false,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            
            return docRef.id;
        } catch (error) {
            console.error('Error creating meeting request:', error);
            throw error;
        }
    },

    // Get meetings for user - FIXED: Remove orderBy to avoid index issues
    getMeetingsForUser: async function(userId) {
        await this.checkFirebase();
        try {
            const snapshot = await db.collection('meetings')
                .where('to', '==', userId)
                .where('status', '==', 'pending')
                .get();
            
            console.log(`📅 Retrieved ${snapshot.size} pending meetings for user: ${userId}`);
            
            const meetings = snapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    ...data,
                    // Convert Firestore timestamp to readable date
                    createdAt: data.createdAt ? data.createdAt.toDate() : new Date()
                };
            });
            
            // Sort manually by creation date (newest first)
            meetings.sort((a, b) => b.createdAt - a.createdAt);
            
            return meetings;
        } catch (error) {
            console.error('Error getting meetings:', error);
            // If there's an index error, try without the status filter
            if (error.code === 'failed-precondition') {
                try {
                    const snapshot = await db.collection('meetings')
                        .where('to', '==', userId)
                        .get();
                    
                    const allMeetings = snapshot.docs.map(doc => {
                        const data = doc.data();
                        return {
                            id: doc.id,
                            ...data,
                            createdAt: data.createdAt ? data.createdAt.toDate() : new Date()
                        };
                    });
                    
                    // Filter pending meetings manually
                    const pendingMeetings = allMeetings.filter(meeting => meeting.status === 'pending');
                    pendingMeetings.sort((a, b) => b.createdAt - a.createdAt);
                    
                    console.log(`📅 Retrieved ${pendingMeetings.length} pending meetings (manual filter)`);
                    return pendingMeetings;
                } catch (fallbackError) {
                    console.error('Fallback meeting query failed:', fallbackError);
                    return [];
                }
            }
            return [];
        }
    },

    // Update meeting status with additional data
    updateMeetingStatus: async function(meetingId, status, additionalData = null) {
        await this.checkFirebase();
        try {
            const updateData = {
                status: status,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };
            
            // Add additional data based on status
            if (status === 'approved' && additionalData) {
                updateData.scheduledTime = additionalData;
            } else if (status === 'denied' && additionalData) {
                updateData.denialReason = additionalData;
            }
            
            await db.collection('meetings').doc(meetingId).update(updateData);
            console.log(`✅ Meeting ${meetingId} status updated to: ${status}`);

            // Get meeting details for notification
            const meetingDoc = await db.collection('meetings').doc(meetingId).get();
            const meeting = meetingDoc.data();
            
            if (meeting) {
                let message = '';
                
                if (status === 'approved') {
                    const scheduledTime = new Date(additionalData).toLocaleString();
                    message = `Your meeting request "${meeting.purpose}" has been approved by ${meeting.toUserName}. Scheduled for: ${scheduledTime}`;
                } else if (status === 'denied') {
                    message = `Your meeting request "${meeting.purpose}" has been denied by ${meeting.toUserName}. Reason: ${additionalData}`;
                } else {
                    message = `Your meeting request "${meeting.purpose}" has been ${status} by ${meeting.toUserName}`;
                }
                
                await this.createNotification({
                    type: 'meeting_response',
                    meetingId: meetingId,
                    fromUserId: meeting.to, // staff
                    fromUserName: meeting.toUserName,
                    toUserId: meeting.from, // student
                    toUserName: meeting.fromUserName,
                    message: message,
                    read: false,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            }
        } catch (error) {
            console.error('Error updating meeting status:', error);
            throw error;
        }
    },

    // ===== NOTIFICATION SYSTEM =====
    createNotification: async function(notificationData) {
        await this.checkFirebase();
        try {
            await db.collection('notifications').add(notificationData);
            console.log('✅ Notification created');
        } catch (error) {
            console.error('Error creating notification:', error);
            throw error;
        }
    },

    getNotificationsForUser: async function(userId) {
        await this.checkFirebase();
        try {
            const snapshot = await db.collection('notifications')
                .where('toUserId', '==', userId)
                .get();
            
            console.log(`🔔 Retrieved ${snapshot.size} notifications for user: ${userId}`);
            
            const notifications = snapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    ...data,
                    // Convert Firestore timestamp to readable date
                    createdAt: data.createdAt ? data.createdAt.toDate() : new Date()
                };
            });
            
            // Sort manually by creation date (newest first)
            notifications.sort((a, b) => b.createdAt - a.createdAt);
            
            return notifications;
        } catch (error) {
            console.error('Error getting notifications:', error);
            return [];
        }
    },

    markNotificationAsRead: async function(notificationId) {
        await this.checkFirebase();
        try {
            await db.collection('notifications').doc(notificationId).update({
                read: true
            });
            console.log('✅ Notification marked as read:', notificationId);
        } catch (error) {
            console.error('Error marking notification as read:', error);
            throw error;
        }
    },

    // ===== ASSIGNMENTS SYSTEM =====
    createAssignment: async function(assignmentData) {
        await this.checkFirebase();
        try {
            const docRef = await db.collection('assignments').add(assignmentData);
            console.log('✅ Assignment created with ID:', docRef.id);
            return docRef.id;
        } catch (error) {
            console.error('Error creating assignment:', error);
            throw error;
        }
    },

    getAssignmentsForStaff: async function(staffId) {
        await this.checkFirebase();
        try {
            const snapshot = await db.collection('assignments')
                .where('createdBy', '==', staffId)
                .get();
            
            console.log(`📚 Retrieved ${snapshot.size} assignments for staff: ${staffId}`);
            
            return snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
        } catch (error) {
            console.error('Error getting staff assignments:', error);
            return [];
        }
    },

    getAssignmentsForStudent: async function(className) {
        await this.checkFirebase();
        try {
            const snapshot = await db.collection('assignments')
                .where('class', '==', className)
                .get();
            
            console.log(`📚 Retrieved ${snapshot.size} assignments for class: ${className}`);
            
            return snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
        } catch (error) {
            console.error('Error getting student assignments:', error);
            return [];
        }
    },

    updateAssignment: async function(assignmentId, updates) {
        await this.checkFirebase();
        try {
            await db.collection('assignments').doc(assignmentId).update(updates);
            console.log('✅ Assignment updated:', assignmentId);
        } catch (error) {
            console.error('Error updating assignment:', error);
            throw error;
        }
    },

    deleteAssignment: async function(assignmentId) {
        await this.checkFirebase();
        try {
            await db.collection('assignments').doc(assignmentId).delete();
            console.log('✅ Assignment deleted:', assignmentId);
        } catch (error) {
            console.error('Error deleting assignment:', error);
            throw error;
        }
    }
};

// ===== TIMETABLE DATA WITH MERGED PERIODS =====
const timetableData = {
    "JAYAKUMARI J K": {
        name: "JAYAKUMARI J K",
        role: "staff",
        dept: "CSE",
        timetable: [
            { 
                day: "MONDAY", 
                periods: [
                    { time: "8:30-9:25", subject: "", class: "" },
                    { time: "9:25-10:20", subject: "", class: "" },
                    { time: "10:30-11:25", subject: "", class: "" },
                    { time: "11:25-12:20", subject: "", class: "" },
                    { time: "12:20-1:30", subject: "LUNCH", class: "BREAK" },
                    { time: "1:30-2:15", subject: "AIML", class: "III CSE B" },
                    { time: "2:15-3:05", subject: "COMPUTER ORGANISATION", class: "IV CSE GROUP A (LAB)", merged: true },
                    { time: "3:05-4:00", subject: "", class: "", hidden: true }
                ]
            },
            { 
                day: "TUESDAY", 
                periods: [
                    { time: "8:30-9:25", subject: "", class: "" },
                    { time: "9:25-10:20", subject: "", class: "" },
                    { time: "10:30-11:25", subject: "COMPUTER ORGANISATION", class: "II CSE B" },
                    { time: "11:25-12:20", subject: "", class: "" },
                    { time: "12:20-1:30", subject: "LUNCH", class: "BREAK" },
                    { time: "1:30-2:15", subject: "COMPUTER ORGANISATION", class: "II CSE B" },
                    { time: "2:15-3:05", subject: "COMPUTER ORGANISATION", class: "II CSE A" },
                    { time: "3:05-4:00", subject: "", class: "" }
                ]
            },
            { 
                day: "WEDNESDAY", 
                periods: [
                    { time: "8:30-9:25", subject: "", class: "" },
                    { time: "9:25-10:20", subject: "COMPUTER ORGANISATION", class: "II CSE A" },
                    { time: "10:30-11:25", subject: "COMPUTER ORGANISATION", class: "IV CSE GROUP A" },
                    { time: "11:25-12:20", subject: "", class: "" },
                    { time: "12:20-1:30", subject: "LUNCH", class: "BREAK" },
                    { time: "1:30-2:15", subject: "COMPUTER ORGANISATION", class: "II CSE B" },
                    { time: "2:15-3:05", subject: "COMPUTER ORGANISATION", class: "III CSE B" },
                    { time: "3:05-4:00", subject: "", class: "" }
                ]
            },
            { 
                day: "THURSDAY", 
                periods: [
                    { time: "8:30-9:25", subject: "COMPUTER ORGANISATION", class: "III CSE B" },
                    { time: "9:25-10:20", subject: "", class: "" },
                    { time: "10:30-11:25", subject: "COMPUTER ORGANISATION", class: "II CSE A" },
                    { time: "11:25-12:20", subject: "", class: "" },
                    { time: "12:20-1:30", subject: "LUNCH", class: "BREAK" },
                    { time: "1:30-2:15", subject: "COMPUTER ORGANISATION", class: "II CSE B" },
                    { time: "2:15-3:05", subject: "", class: "" },
                    { time: "3:05-4:00", subject: "", class: "" }
                ]
            },
            { 
                day: "FRIDAY", 
                periods: [
                    { time: "8:30-9:25", subject: "COMPUTER ORGANISATION", class: "II CSE A" },
                    { time: "9:25-10:20", subject: "COMPUTER ORGANISATION", class: "III CSE B" },
                    { time: "10:30-11:25", subject: "ARVR LAB-CO", class: "IV CSE GROUP A" },
                    { time: "11:25-12:20", subject: "SEMINAR", class: "II CSE B" },
                    { time: "12:20-1:30", subject: "LUNCH", class: "BREAK" },
                    { time: "1:30-2:15", subject: "COMPUTER ORGANISATION LAB", class: "III CSE B" },
                    { time: "2:15-3:05", subject: "AIML", class: "II CSE A" },
                    { time: "3:05-4:00", subject: "COMPUTER ORGANISATION", class: "IV CSE GROUP A" }
                ]
            },
            { 
                day: "SATURDAY", 
                periods: [
                    { time: "8:30-9:25", subject: "COMPUTER ORGANISATION", class: "II CSE B" },
                    { time: "9:25-10:20", subject: "ARVR LAB-CO", class: "III CSE B" },
                    { time: "10:30-11:25", subject: "SEMINAR", class: "IV CSE GROUP A" },
                    { time: "11:25-12:20", subject: "AIML", class: "II CSE A" },
                    { time: "12:20-1:30", subject: "", class: "", hidden: true },
                    { time: "1:30-2:15", subject: "", class: "", hidden: true },
                    { time: "2:15-3:05", subject: "", class: "", hidden: true },
                    { time: "3:05-4:00", subject: "", class: "", hidden: true }
                ]
            }
        ],
        subjects: [
            "COMPUTER ORGANISATION",
            "COMPUTER ORGANISATION LAB", 
            "ARVR LAB-CO",
            "SEMINAR",
            "AIML",
            "WEB ESSENTIALS",
            "WEB ESSENTIALS LAB",
            "DATA STRUCTURES",
            "DATA STRUCTURES LAB",
            "PYTHON PROGRAMMING",
            "PYTHON PROGRAMMING LAB",
            "HUMAN VALUES AND ETHICS",
            "COMPILER DESIGN",
            "FOUNDATION OF DATA SCIENCE",
            "FOUNDATION OF DATA SCIENCE LAB",
            "BIG DATA ANALYTICS",
            "CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES",
            "CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES LAB",
            "OBJECT ORIENTED PROGRAMMING",
            "OBJECT ORIENTED PROGRAMMING LAB",
            "SOFTWARE ENGINEERING",
            "IOT LAB",
            "IOT",
            "LIBRARY",
            "PD LAB",
            "PD",
            "CYBER SECURITY",
            "MINI PROJECT",
            "C PROGRAMMING AND DATA STRUCTURES",
            "C PROGRAMMING AND DATA STRUCTURES LAB",
            "GAME DEVELOPMENT",
            "DESIGN THINKING"
        ]
    }
};

// ===== ENHANCED TIMETABLE EDITING SYSTEM =====
const timetableEditor = {
    currentEditingStaff: null,
    originalTimetable: null,
    currentEditingCell: null,
    mergeStartCell: null,
    mergeEndCell: null,

    init: function() {
        this.setupEditModal();
        this.setupQuickEditing();
        this.setupMergeModal();
        console.log('✅ Enhanced timetable editor initialized');
    },

    setupEditModal: function() {
        const modal = document.getElementById('editTimetableModal');
        const closeBtn = document.getElementById('editTimetableCloseBtn');
        const saveBtn = document.getElementById('saveTimetableBtn');
        const resetBtn = document.getElementById('resetTimetableBtn');

        if (closeBtn) closeBtn.onclick = () => this.closeEditModal();
        if (saveBtn) saveBtn.addEventListener('click', () => this.saveTimetable());
        if (resetBtn) resetBtn.addEventListener('click', () => this.resetTimetable());

        window.addEventListener('click', (e) => {
            if (e.target === modal) this.closeEditModal();
        });
    },

    setupMergeModal: function() {
        const modal = document.getElementById('mergeModal');
        const closeBtn = document.getElementById('mergeCloseBtn');
        const confirmBtn = document.getElementById('confirmMerge');
        const cancelBtn = document.getElementById('cancelMerge');

        if (closeBtn) closeBtn.onclick = () => this.closeMergeModal();
        if (cancelBtn) cancelBtn.onclick = () => this.closeMergeModal();
        if (confirmBtn) confirmBtn.addEventListener('click', () => this.confirmMerge());

        window.addEventListener('click', (e) => {
            if (e.target === modal) this.closeMergeModal();
        });
    },

    openMergeModal: function(startCell, endCell) {
        this.mergeStartCell = startCell;
        this.mergeEndCell = endCell;
        
        const modal = document.getElementById('mergeModal');
        const preview = document.getElementById('mergePreview');
        
        // Show which periods will be merged
        const startDay = startCell.dataset.day;
        const startPeriod = parseInt(startCell.dataset.period);
        const endDay = endCell.dataset.day;
        const endPeriod = parseInt(endCell.dataset.period);
        
        preview.innerHTML = `
            <p><strong>Merging Periods:</strong></p>
            <p>${startDay}, Period ${startPeriod + 1} to ${endPeriod + 1}</p>
            <p>Time: ${this.getPeriodTime(startPeriod)} to ${this.getPeriodTime(endPeriod)}</p>
        `;
        
        // Populate subject options
        this.populateMergeSubjects();
        
        if (modal) {
            modal.style.display = 'flex';
        }
    },

    populateMergeSubjects: function() {
        const subjectSelect = document.getElementById('mergeSubjectSelect');
        subjectSelect.innerHTML = '<option value="">Select Subject</option>';
        
        // Add predefined subjects
        const allSubjects = [
            "COMPUTER ORGANISATION",
            "COMPUTER ORGANISATION LAB", 
            "ARVR LAB-CO",
            "SEMINAR",
            "AIML",
            "WEB ESSENTIALS",
            "WEB ESSENTIALS LAB",
            "DATA STRUCTURES",
            "DATA STRUCTURES LAB",
            "PYTHON PROGRAMMING",
            "PYTHON PROGRAMMING LAB",
            "HUMAN VALUES AND ETHICS",
            "COMPILER DESIGN",
            "FOUNDATION OF DATA SCIENCE",
            "FOUNDATION OF DATA SCIENCE LAB",
            "BIG DATA ANALYTICS",
            "CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES",
            "CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES LAB",
            "OBJECT ORIENTED PROGRAMMING",
            "OBJECT ORIENTED PROGRAMMING LAB",
            "SOFTWARE ENGINEERING",
            "IOT LAB",
            "IOT",
            "LIBRARY",
            "PD LAB",
            "PD",
            "CYBER SECURITY",
            "MINI PROJECT",
            "C PROGRAMMING AND DATA STRUCTURES",
            "C PROGRAMMING AND DATA STRUCTURES LAB",
            "GAME DEVELOPMENT",
            "DESIGN THINKING",
            "BREAK",
            "LUNCH"
        ];
        
        allSubjects.forEach(subject => {
            subjectSelect.innerHTML += `<option value="${subject}">${this.getShortSubjectName(subject)}</option>`;
        });
    },

    confirmMerge: function() {
        if (!this.mergeStartCell || !this.mergeEndCell) return;
        
        const subjectSelect = document.getElementById('mergeSubjectSelect');
        const classInput = document.getElementById('mergeClassInput');
        const customSubjectInput = document.getElementById('customSubjectInput');
        
        const subject = customSubjectInput.value.trim() || subjectSelect.value;
        const className = classInput.value.trim();
        
        if (!subject) {
            meetingSystem.showToast('⚠️ Please select or enter a subject', 'warning');
            return;
        }
        
        this.mergePeriods(this.mergeStartCell, this.mergeEndCell, subject, className);
        this.closeMergeModal();
    },

    mergePeriods: function(startCell, endCell, subject, className) {
        const startDay = startCell.dataset.day;
        const startPeriod = parseInt(startCell.dataset.period);
        const endDay = endCell.dataset.day;
        const endPeriod = parseInt(endCell.dataset.period);
        
        // Check if same day and consecutive periods
        if (startDay !== endDay) {
            meetingSystem.showToast('❌ Can only merge periods on the same day', 'error');
            return;
        }
        
        if (startPeriod >= endPeriod) {
            meetingSystem.showToast('❌ End period must be after start period', 'error');
            return;
        }
        
        const dayIndex = timetableData[this.currentEditingStaff.name].timetable.findIndex(d => d.day === startDay);
        if (dayIndex === -1) return;
        
        const periodsToMerge = [];
        for (let i = startPeriod; i <= endPeriod; i++) {
            periodsToMerge.push(i);
        }
        
        // Create merged period data
        const mergedPeriod = {
            subject: subject,
            class: className,
            time: `${this.getPeriodTime(startPeriod).split('-')[0]}-${this.getPeriodTime(endPeriod).split('-')[1]}`,
            merged: true,
            originalPeriods: periodsToMerge
        };
        
        // Update the first period with merged data
        timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[startPeriod] = mergedPeriod;
        
        // Mark subsequent periods as hidden
        for (let i = startPeriod + 1; i <= endPeriod; i++) {
            timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[i] = {
                ...timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[i],
                hidden: true
            };
        }
        
        // Re-render the timetable
        this.renderEditableTimetable(timetableData[this.currentEditingStaff.name]);
        meetingSystem.showToast('✅ Periods merged successfully!', 'success');
    },

    setupQuickEditing: function() {
        document.addEventListener('click', (e) => {
            const cell = e.target.closest('.editable-period');
            if (cell && !e.target.closest('.period-actions')) {
                // Check if shift key is pressed for multi-select
                if (e.shiftKey && this.currentEditingCell) {
                    this.selectRangeForMerge(this.currentEditingCell, cell);
                } else {
                    this.quickEditPeriod(cell);
                }
            }
        });

        // Setup quick edit popover events
        const saveQuickBtn = document.querySelector('.btn-save-quick');
        const cancelQuickBtn = document.querySelector('.btn-cancel-quick');
        
        if (saveQuickBtn) {
            saveQuickBtn.addEventListener('click', () => this.saveQuickEdit());
        }
        
        if (cancelQuickBtn) {
            cancelQuickBtn.addEventListener('click', () => this.hideQuickEditPopover());
        }
    },

    selectRangeForMerge: function(startCell, endCell) {
        // Highlight the range
        document.querySelectorAll('.editable-period').forEach(c => {
            c.classList.remove('merge-selected');
        });
        
        const startDay = startCell.dataset.day;
        const startPeriod = parseInt(startCell.dataset.period);
        const endDay = endCell.dataset.day;
        const endPeriod = parseInt(endCell.dataset.period);
        
        if (startDay !== endDay) {
            meetingSystem.showToast('❌ Can only merge periods on the same day', 'error');
            return;
        }
        
        // Select all cells in the range
        const cells = document.querySelectorAll(`[data-day="${startDay}"] .editable-period`);
        for (let i = Math.min(startPeriod, endPeriod); i <= Math.max(startPeriod, endPeriod); i++) {
            if (cells[i] && !cells[i].classList.contains('disabled')) {
                cells[i].classList.add('merge-selected');
            }
        }
        
        // Open merge modal
        this.openMergeModal(
            startPeriod < endPeriod ? startCell : endCell,
            startPeriod < endPeriod ? endCell : startCell
        );
    },

    closeMergeModal: function() {
        const modal = document.getElementById('mergeModal');
        if (modal) {
            modal.style.display = 'none';
        }
        
        // Clear merge selection
        document.querySelectorAll('.editable-period').forEach(c => {
            c.classList.remove('merge-selected');
        });
        
        this.mergeStartCell = null;
        this.mergeEndCell = null;
        
        // Clear form fields
        document.getElementById('mergeSubjectSelect').value = '';
        document.getElementById('mergeClassInput').value = '';
        document.getElementById('customSubjectInput').value = '';
    },

    openEditModal: function(staff = null) {
        this.currentEditingStaff = staff || currentUser;
        
        const staffTimetable = timetableData[this.currentEditingStaff.name];
        if (!staffTimetable) {
            meetingSystem.showToast('❌ No timetable data found', 'error');
            return;
        }
        
        this.originalTimetable = JSON.parse(JSON.stringify(staffTimetable));
        
        const modal = document.getElementById('editTimetableModal');
        const title = document.getElementById('editTimetableTitle');
        
        if (title) title.textContent = `Edit Timetable - ${this.currentEditingStaff.name}`;
        
        this.renderEditableTimetable(staffTimetable);
        
        if (modal) {
            modal.style.display = 'flex';
        }
    },

    renderEditableTimetable: function(staffData) {
        const container = document.getElementById('editTimetableContainer');
        if (!container || !staffData) return;

        const { timetable } = staffData;
        
        let html = `
            <table class="timetable editable-timetable">
                <thead>
                    <tr>
                        <th class="day-header">DAYS</th>
                        <th>I<br><span class="period-time">8:30-9:25</span></th>
                        <th>II<br><span class="period-time">9:25-10:20</span></th>
                        <th>III<br><span class="period-time">10:30-11:25</span></th>
                        <th>IV<br><span class="period-time">11:25-12:20</span></th>
                        <th>LUNCH<br><span class="period-time">12:20-1:30</span></th>
                        <th>V<br><span class="period-time">1:30-2:15</span></th>
                        <th>VI<br><span class="period-time">2:15-3:05</span></th>
                        <th>VII<br><span class="period-time">3:05-4:00</span></th>
                    </tr>
                </thead>
                <tbody>
        `;
        
        // Define day structures
        const dayStructures = {
            'MONDAY': { periods: 8, fullDay: false },
            'TUESDAY': { periods: 8, fullDay: false },
            'WEDNESDAY': { periods: 8, fullDay: false },
            'THURSDAY': { periods: 8, fullDay: false },
            'FRIDAY': { periods: 8, fullDay: true },
            'SATURDAY': { periods: 4, fullDay: false }
        };

        Object.entries(dayStructures).forEach(([dayName, structure]) => {
            const daySchedule = timetable.find(day => day.day === dayName) || { day: dayName, periods: [] };
            
            html += `<tr data-day="${dayName}">`;
            html += `<td class="day-header">${dayName}</td>`;
            
            // Render periods based on day structure
            for (let i = 0; i < structure.periods; i++) {
                const period = daySchedule.periods[i] || { subject: '', class: '', time: this.getPeriodTime(i) };
                const subjectClass = getSubjectClass(period.subject);
                const isEmpty = !period.subject && !period.class;
                const isMerged = period.merged;
                
                html += `<td class="editable-period ${subjectClass} ${isEmpty ? 'empty' : ''} ${isMerged ? 'merged-period' : ''}" 
                          data-day="${dayName}" data-period="${i}">`;
                
                if (!isEmpty) {
                    html += `
                        <div class="period-content">
                            <div class="period-subject">${period.subject}</div>
                            <div class="period-class">${period.class}</div>
                            <div class="period-time">${period.time}</div>
                            ${isMerged ? `<div class="merged-info">Merged</div>` : ''}
                        </div>
                        <div class="period-actions">
                            <button class="period-action-btn edit" onclick="event.stopPropagation(); timetableEditor.quickEditPeriod(this.parentElement.parentElement)">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="period-action-btn delete" onclick="event.stopPropagation(); timetableEditor.clearPeriod(this.parentElement.parentElement)">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    `;
                } else {
                    html += `
                        <div class="period-content empty-content">
                            <i class="fas fa-plus"></i>
                            <div class="period-time">${period.time}</div>
                        </div>
                    `;
                }
                
                html += `</td>`;
            }
            
            // Fill remaining cells for shorter days
            if (structure.periods < 8) {
                for (let i = structure.periods; i < 8; i++) {
                    html += `<td class="editable-period disabled" style="opacity: 0.3; cursor: not-allowed;">
                        <div class="period-content">
                            <div class="period-time">${this.getPeriodTime(i)}</div>
                            <div style="font-size: 0.7rem; color: #999;">No Class</div>
                        </div>
                    </td>`;
                }
            }
            
            html += `</tr>`;
        });
        
        html += `</tbody></table>`;
        container.innerHTML = html;
    },

    getPeriodTime: function(periodIndex) {
        const times = [
            '8:30-9:25', '9:25-10:20', '10:30-11:25', '11:25-12:20',
            '12:20-1:30', '1:30-2:15', '2:15-3:05', '3:05-4:00'
        ];
        return times[periodIndex] || '';
    },

    quickEditPeriod: function(cell) {
        if (cell.classList.contains('disabled')) return;
        
        this.currentEditingCell = cell;
        
        // Show editing state
        document.querySelectorAll('.editable-period').forEach(c => c.classList.remove('editing'));
        cell.classList.add('editing');
        
        const day = cell.dataset.day;
        const period = parseInt(cell.dataset.period);
        
        const dayIndex = timetableData[this.currentEditingStaff.name].timetable.findIndex(d => d.day === day);
        const periodData = timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[period];
        
        // Show quick edit popover
        this.showQuickEditPopover(cell, periodData);
    },

    showQuickEditPopover: function(cell, periodData) {
        const popover = document.getElementById('quickEditPopover');
        const subjectSelect = popover.querySelector('.quick-subject-select');
        const classInput = popover.querySelector('.quick-class-input');
        
        // Populate subject options
        subjectSelect.innerHTML = '<option value="">Select Subject</option>';
        timetableData[this.currentEditingStaff.name].subjects.forEach(subject => {
            subjectSelect.innerHTML += `<option value="${subject}">${this.getShortSubjectName(subject)}</option>`;
        });
        
        // Set current values
        subjectSelect.value = periodData.subject || '';
        classInput.value = periodData.class || '';
        
        // Position popover
        const rect = cell.getBoundingClientRect();
        popover.style.top = `${rect.top + window.scrollY}px`;
        popover.style.left = `${rect.left + window.scrollX}px`;
        
        popover.classList.remove('hidden');
        
        // Focus on subject select
        subjectSelect.focus();
    },

    hideQuickEditPopover: function() {
        const popover = document.getElementById('quickEditPopover');
        popover.classList.add('hidden');
        
        if (this.currentEditingCell) {
            this.currentEditingCell.classList.remove('editing');
            this.currentEditingCell = null;
        }
    },

    saveQuickEdit: function() {
        if (!this.currentEditingCell) return;
        
        const popover = document.getElementById('quickEditPopover');
        const subjectSelect = popover.querySelector('.quick-subject-select');
        const classInput = popover.querySelector('.quick-class-input');
        
        const subject = subjectSelect.value;
        const className = classInput.value;
        
        const day = this.currentEditingCell.dataset.day;
        const period = parseInt(this.currentEditingCell.dataset.period);
        
        this.updateSinglePeriod(day, period, {
            subject: subject,
            class: className,
            time: this.getPeriodTime(period)
        });
        
        this.updateCellAppearance(this.currentEditingCell);
        this.currentEditingCell.classList.add('success-flash');
        setTimeout(() => this.currentEditingCell.classList.remove('success-flash'), 600);
        
        this.hideQuickEditPopover();
        meetingSystem.showToast('✅ Period updated successfully!', 'success');
    },

    updateSinglePeriod: function(day, period, updates) {
        const dayIndex = timetableData[this.currentEditingStaff.name].timetable.findIndex(d => d.day === day);
        if (dayIndex === -1) return;
        
        timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[period] = {
            ...timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[period],
            ...updates
        };
    },

    updateCellAppearance: function(cell) {
        const day = cell.dataset.day;
        const period = parseInt(cell.dataset.period);
        
        const dayIndex = timetableData[this.currentEditingStaff.name].timetable.findIndex(d => d.day === day);
        if (dayIndex === -1) return;
        
        const periodData = timetableData[this.currentEditingStaff.name].timetable[dayIndex].periods[period];
        const isEmpty = !periodData.subject && !periodData.class;
        
        cell.className = `editable-period ${getSubjectClass(periodData.subject)} ${isEmpty ? 'empty' : ''} ${periodData.merged ? 'merged-period' : ''}`;
        
        if (!isEmpty) {
            cell.innerHTML = `
                <div class="period-content">
                    <div class="period-subject">${periodData.subject}</div>
                    <div class="period-class">${periodData.class}</div>
                    <div class="period-time">${periodData.time}</div>
                    ${periodData.merged ? `<div class="merged-info">Merged</div>` : ''}
                </div>
                <div class="period-actions">
                    <button class="period-action-btn edit" onclick="event.stopPropagation(); timetableEditor.quickEditPeriod(this.parentElement.parentElement)">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="period-action-btn delete" onclick="event.stopPropagation(); timetableEditor.clearPeriod(this.parentElement.parentElement)">
                        <i class="fas fa-trash"></i>
                    </button>
                </div>
            `;
        } else {
            cell.innerHTML = `
                <div class="period-content empty-content">
                    <i class="fas fa-plus"></i>
                    <div class="period-time">${periodData.time}</div>
                </div>
            `;
        }
    },

    clearPeriod: function(cell) {
        if (!confirm('Clear this period?')) return;
        
        const day = cell.dataset.day;
        const period = parseInt(cell.dataset.period);
        
        this.updateSinglePeriod(day, period, {
            subject: '',
            class: '',
            merged: false
        });
        
        this.updateCellAppearance(cell);
        meetingSystem.showToast('✅ Period cleared!', 'success');
    },

    clearAllPeriods: function() {
        if (!confirm('Clear ALL periods? This cannot be undone.')) return;
        
        timetableData[this.currentEditingStaff.name].timetable.forEach(day => {
            day.periods.forEach(period => {
                if (!period.hidden) {
                    period.subject = '';
                    period.class = '';
                    period.merged = false;
                }
            });
        });
        
        this.renderEditableTimetable(timetableData[this.currentEditingStaff.name]);
        meetingSystem.showToast('✅ All periods cleared!', 'success');
    },

    fillAllBreaks: function() {
        timetableData[this.currentEditingStaff.name].timetable.forEach(day => {
            // Set lunch break
            if (day.periods[4]) {
                day.periods[4] = {
                    subject: 'LUNCH',
                    class: 'BREAK',
                    time: '12:20-1:30'
                };
            }
        });
        
        this.renderEditableTimetable(timetableData[this.currentEditingStaff.name]);
        meetingSystem.showToast('✅ Breaks filled automatically!', 'success');
    },

    autoSchedule: function() {
        meetingSystem.showToast('🔧 Auto-schedule feature coming soon!', 'info');
    },

    showQuickHelp: function() {
        meetingSystem.showToast('💡 Click on any period to edit. Use quick tools for bulk actions.', 'info');
    },

    showMergeHelp: function() {
        meetingSystem.showToast('🔧 Hold SHIFT and click two periods to merge them into one longer period.', 'info');
    },

    getShortSubjectName: function(fullName) {
        const shortNames = {
            'COMPUTER ORGANISATION': 'CO',
            'COMPUTER ORGANISATION LAB': 'CO Lab',
            'ARVR LAB-CO': 'AR/VR Lab',
            'AIML': 'AIML',
            'SEMINAR': 'Seminar',
            'WEB ESSENTIALS': 'Web',
            'WEB ESSENTIALS LAB': 'Web Lab',
            'DATA STRUCTURES': 'DS',
            'DATA STRUCTURES LAB': 'DS Lab',
            'PYTHON PROGRAMMING': 'Python',
            'PYTHON PROGRAMMING LAB': 'Python Lab',
            'HUMAN VALUES AND ETHICS': 'HVE',
            'COMPILER DESIGN': 'Compiler',
            'FOUNDATION OF DATA SCIENCE': 'FDS',
            'FOUNDATION OF DATA SCIENCE LAB': 'FDS Lab',
            'BIG DATA ANALYTICS': 'BDA',
            'CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES': 'Crypto',
            'CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES LAB': 'Crypto Lab',
            'OBJECT ORIENTED PROGRAMMING': 'OOP',
            'OBJECT ORIENTED PROGRAMMING LAB': 'OOP Lab',
            'SOFTWARE ENGINEERING': 'SE',
            'IOT LAB': 'IoT Lab',
            'IOT': 'IoT',
            'LIBRARY': 'Library',
            'PD LAB': 'PD Lab',
            'PD': 'PD',
            'CYBER SECURITY': 'Cyber',
            'MINI PROJECT': 'Mini Proj',
            'C PROGRAMMING AND DATA STRUCTURES': 'C & DS',
            'C PROGRAMMING AND DATA STRUCTURES LAB': 'C & DS Lab',
            'GAME DEVELOPMENT': 'Game Dev',
            'DESIGN THINKING': 'Design',
            'BREAK': 'Break',
            'LUNCH': 'Lunch'
        };
        return shortNames[fullName] || fullName.split(' ')[0];
    },

    saveTimetable: function() {
        // Simulate saving - in real app, save to Firebase
        meetingSystem.showToast('✅ Timetable saved successfully!', 'success');
        
        // Show saving animation
        const saveBtn = document.getElementById('saveTimetableBtn');
        const originalText = saveBtn.innerHTML;
        saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
        saveBtn.disabled = true;
        
        setTimeout(() => {
            saveBtn.innerHTML = originalText;
            saveBtn.disabled = false;
            console.log('Timetable saved:', timetableData[this.currentEditingStaff.name]);
        }, 1500);
    },

    resetTimetable: function() {
        if (!confirm('Reset all changes? This cannot be undone.')) return;
        
        if (this.originalTimetable) {
            timetableData[this.currentEditingStaff.name] = JSON.parse(JSON.stringify(this.originalTimetable));
            this.renderEditableTimetable(timetableData[this.currentEditingStaff.name]);
            meetingSystem.showToast('✅ Timetable reset!', 'success');
        }
    },

    closeEditModal: function() {
        const modal = document.getElementById('editTimetableModal');
        if (modal) {
            modal.style.display = 'none';
        }
        this.hideQuickEditPopover();
        this.currentEditingStaff = null;
        this.originalTimetable = null;
    }
};

// ===== ASSIGNMENTS SYSTEM =====
const assignmentsSystem = {
    currentAssignment: null,
    
    init: function() {
        this.setupModals();
        this.setupEventListeners();
        console.log('✅ Assignments system initialized');
    },
    
    setupModals: function() {
        // Create Assignment Modal
        const createModal = document.getElementById('createAssignmentModal');
        const createCloseBtn = document.getElementById('createAssignmentCloseBtn');
        const saveBtn = document.getElementById('saveAssignmentBtn');
        
        if (createCloseBtn) createCloseBtn.onclick = () => this.closeCreateModal();
        if (saveBtn) saveBtn.addEventListener('click', () => this.createAssignment());
        
        window.addEventListener('click', (e) => {
            if (e.target === createModal) this.closeCreateModal();
        });
        
        // Submit Assignment Modal
        const submitModal = document.getElementById('submitAssignmentModal');
        const submitCloseBtn = document.getElementById('submitAssignmentCloseBtn');
        const confirmSubmitBtn = document.getElementById('confirmSubmissionBtn');
        
        if (submitCloseBtn) submitCloseBtn.onclick = () => this.closeSubmitModal();
        if (confirmSubmitBtn) confirmSubmitBtn.addEventListener('click', () => this.submitAssignment());
        
        window.addEventListener('click', (e) => {
            if (e.target === submitModal) this.closeSubmitModal();
        });
        
        // View Submissions Modal
        const viewModal = document.getElementById('viewSubmissionsModal');
        const viewCloseBtn = document.getElementById('viewSubmissionsCloseBtn');
        
        if (viewCloseBtn) viewCloseBtn.onclick = () => this.closeSubmissionsModal();
        
        window.addEventListener('click', (e) => {
            if (e.target === viewModal) this.closeSubmissionsModal();
        });
    },
    
    setupEventListeners: function() {
        // Create assignment button
        const createBtn = document.getElementById('createAssignmentBtn');
        if (createBtn) {
            createBtn.addEventListener('click', () => this.openCreateModal());
        }
        
        // Class filter for staff
        const classFilter = document.getElementById('classFilter');
        if (classFilter) {
            classFilter.addEventListener('change', () => this.loadStaffAssignments());
        }
        
        // Download buttons
        const downloadSubmittedBtn = document.getElementById('downloadSubmittedList');
        const downloadNotSubmittedBtn = document.getElementById('downloadNotSubmittedList');
        
        if (downloadSubmittedBtn) {
            downloadSubmittedBtn.addEventListener('click', () => this.downloadSubmittedList());
        }
        
        if (downloadNotSubmittedBtn) {
            downloadNotSubmittedBtn.addEventListener('click', () => this.downloadNotSubmittedList());
        }
    },
    
    showAssignmentsPage: function() {
        if (currentUser.role === 'student') {
            document.getElementById('studentAssignmentsView').classList.remove('hidden');
            document.getElementById('staffAssignmentsView').classList.add('hidden');
            this.loadStudentAssignments();
        } else {
            document.getElementById('staffAssignmentsView').classList.remove('hidden');
            document.getElementById('studentAssignmentsView').classList.add('hidden');
            this.loadStaffAssignments();
        }
    },
    
    openCreateModal: function() {
        const modal = document.getElementById('createAssignmentModal');
        if (modal) {
            // Clear form
            document.getElementById('assignmentTitle').value = '';
            document.getElementById('assignmentDescription').value = '';
            document.getElementById('assignmentDueDate').value = '';
            document.getElementById('assignmentFile').value = '';
            modal.style.display = 'flex';
        }
    },
    
    closeCreateModal: function() {
        const modal = document.getElementById('createAssignmentModal');
        if (modal) modal.style.display = 'none';
    },
    
    openSubmitModal: function(assignment) {
        this.currentAssignment = assignment;
        const modal = document.getElementById('submitAssignmentModal');
        const title = document.getElementById('submitAssignmentTitle');
        const details = document.getElementById('assignmentDetails');
        
        if (modal && title && details) {
            title.textContent = `Submit: ${assignment.title}`;
            
            const dueDate = new Date(assignment.dueDate).toLocaleString();
            
            details.innerHTML = `
                <p><strong>Description:</strong> ${assignment.description}</p>
                <p><strong>Due Date:</strong> ${dueDate}</p>
                <p><strong>Class:</strong> ${assignment.class}</p>
                ${assignment.fileUrl ? `<p><a href="${assignment.fileUrl}" target="_blank" style="color: var(--primary-color);">Download Assignment File</a></p>` : ''}
            `;
            
            // Clear file input
            document.getElementById('submissionFile').value = '';
            modal.style.display = 'flex';
        }
    },
    
    closeSubmitModal: function() {
        const modal = document.getElementById('submitAssignmentModal');
        if (modal) modal.style.display = 'none';
        this.currentAssignment = null;
    },
    
    openSubmissionsModal: function(assignment) {
        this.currentAssignment = assignment;
        const modal = document.getElementById('viewSubmissionsModal');
        const title = document.getElementById('submissionsAssignmentTitle');
        
        if (modal && title) {
            title.textContent = `Submissions: ${assignment.title}`;
            this.loadSubmissions(assignment.id);
            modal.style.display = 'flex';
        }
    },
    
    closeSubmissionsModal: function() {
        const modal = document.getElementById('viewSubmissionsModal');
        if (modal) modal.style.display = 'none';
        this.currentAssignment = null;
    },
    
    createAssignment: async function() {
        try {
            const title = document.getElementById('assignmentTitle').value.trim();
            const description = document.getElementById('assignmentDescription').value.trim();
            const dueDate = document.getElementById('assignmentDueDate').value;
            const classValue = document.getElementById('assignmentClass').value;
            const fileInput = document.getElementById('assignmentFile');
            
            if (!title || !description || !dueDate) {
                meetingSystem.showToast('⚠️ Please fill in all required fields', 'warning');
                return;
            }
            
            // Create assignment data
            const assignmentData = {
                title: title,
                description: description,
                dueDate: dueDate,
                class: classValue,
                createdBy: currentUser.id,
                createdByName: currentUser.name,
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                submissions: {}
            };
            
            // Handle file upload
            if (fileInput.files.length > 0) {
                const file = fileInput.files[0];
                // In a real implementation, you would upload to Firebase Storage
                // For now, we'll store a placeholder
                assignmentData.fileName = file.name;
                assignmentData.fileUrl = `#${file.name}`; // Placeholder
            }
            
            // Save to Firestore
            await databaseService.createAssignment(assignmentData);
            
            meetingSystem.showToast('✅ Assignment created successfully!', 'success');
            this.closeCreateModal();
            this.loadStaffAssignments();
            
        } catch (error) {
            console.error('Error creating assignment:', error);
            meetingSystem.showToast('❌ Error creating assignment', 'error');
        }
    },
    
    submitAssignment: async function() {
        try {
            if (!this.currentAssignment) return;
            
            const fileInput = document.getElementById('submissionFile');
            
            if (fileInput.files.length === 0) {
                meetingSystem.showToast('⚠️ Please select a file to submit', 'warning');
                return;
            }
            
            const file = fileInput.files[0];
            
            // Update assignment with submission
            await databaseService.updateAssignment(this.currentAssignment.id, {
                [`submissions.${currentUser.id}`]: {
                    studentName: currentUser.name,
                    studentUsername: currentUser.username,
                    submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
                    fileName: file.name,
                    fileUrl: `#${file.name}`, // Placeholder for actual file URL
                    status: 'submitted'
                }
            });
            
            meetingSystem.showToast('✅ Assignment submitted successfully!', 'success');
            this.closeSubmitModal();
            this.loadStudentAssignments();
            
        } catch (error) {
            console.error('Error submitting assignment:', error);
            meetingSystem.showToast('❌ Error submitting assignment', 'error');
        }
    },
    
    loadStaffAssignments: async function() {
        const container = document.getElementById('staffAssignmentsContainer');
        if (!container) return;
        
        container.innerHTML = '<div class="loading">Loading assignments...</div>';
        
        try {
            const classFilter = document.getElementById('classFilter').value;
            let query = db.collection('assignments').where('createdBy', '==', currentUser.id);
            
            const snapshot = await query.get();
            const assignments = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            
            // Filter by class if selected
            const filteredAssignments = classFilter ? 
                assignments.filter(a => a.class === classFilter) : assignments;
            
            this.renderStaffAssignments(filteredAssignments, container);
            
        } catch (error) {
            console.error('Error loading staff assignments:', error);
            container.innerHTML = '<div class="empty-state">Error loading assignments</div>';
        }
    },
    
    loadStudentAssignments: async function() {
        const container = document.getElementById('studentAssignmentsContainer');
        if (!container) return;
        
        container.innerHTML = '<div class="loading">Loading assignments...</div>';
        
        try {
            // Get assignments for student's class
            const snapshot = await db.collection('assignments')
                .where('class', '==', currentUser.class)
                .get();
            
            const assignments = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data(),
                hasSubmitted: doc.data().submissions && doc.data().submissions[currentUser.id]
            }));
            
            this.renderStudentAssignments(assignments, container);
            
        } catch (error) {
            console.error('Error loading student assignments:', error);
            container.innerHTML = '<div class="empty-state">Error loading assignments</div>';
        }
    },
    
    renderStaffAssignments: function(assignments, container) {
        if (assignments.length === 0) {
            container.innerHTML = '<div class="empty-state">No assignments found. Create your first assignment!</div>';
            return;
        }
        
        let html = '';
        
        assignments.forEach(assignment => {
            const dueDate = new Date(assignment.dueDate).toLocaleString();
            const submissionCount = assignment.submissions ? Object.keys(assignment.submissions).length : 0;
            const isOverdue = new Date(assignment.dueDate) < new Date();
            
            html += `
                <div class="assignment-card staff-assignment">
                    <div class="assignment-header">
                        <h3>${assignment.title}</h3>
                        <span class="assignment-status ${isOverdue ? 'overdue' : 'active'}">
                            ${isOverdue ? 'Overdue' : 'Active'}
                        </span>
                    </div>
                    
                    <div class="assignment-details">
                        <p><strong>Class:</strong> ${assignment.class}</p>
                        <p><strong>Due:</strong> ${dueDate}</p>
                        <p><strong>Submissions:</strong> ${submissionCount} students</p>
                    </div>
                    
                    <div class="assignment-actions">
                        <button class="btn-primary" onclick="assignmentsSystem.openSubmissionsModal(${JSON.stringify(assignment).replace(/"/g, '&quot;')})">
                            <i class="fas fa-eye"></i> View Submissions (${submissionCount})
                        </button>
                        <button class="btn-secondary" onclick="assignmentsSystem.deleteAssignment('${assignment.id}')">
                            <i class="fas fa-trash"></i> Delete
                        </button>
                    </div>
                </div>
            `;
        });
        
        container.innerHTML = html;
    },
    
    renderStudentAssignments: function(assignments, container) {
        if (assignments.length === 0) {
            container.innerHTML = '<div class="empty-state">No assignments available for your class.</div>';
            return;
        }
        
        let html = '';
        
        assignments.forEach(assignment => {
            const dueDate = new Date(assignment.dueDate).toLocaleString();
            const isOverdue = new Date(assignment.dueDate) < new Date();
            const isSubmitted = assignment.hasSubmitted;
            
            html += `
                <div class="assignment-card student-assignment ${isOverdue ? 'overdue' : ''}">
                    <div class="assignment-header">
                        <h3>${assignment.title}</h3>
                        <span class="submission-status ${isSubmitted ? 'submitted' : 'pending'}">
                            ${isSubmitted ? '✓ Submitted' : '⏰ Pending'}
                        </span>
                    </div>
                    
                    <div class="assignment-details">
                        <p><strong>By:</strong> ${assignment.createdByName}</p>
                        <p><strong>Due:</strong> ${dueDate}</p>
                        <p><strong>Description:</strong> ${assignment.description}</p>
                    </div>
                    
                    <div class="assignment-actions">
                        ${!isSubmitted ? `
                            <button class="btn-primary" onclick="assignmentsSystem.openSubmitModal(${JSON.stringify(assignment).replace(/"/g, '&quot;')})">
                                <i class="fas fa-upload"></i> Submit Assignment
                            </button>
                        ` : `
                            <button class="btn-secondary" disabled>
                                <i class="fas fa-check"></i> Already Submitted
                            </button>
                        `}
                        
                        ${assignment.fileUrl ? `
                            <a href="${assignment.fileUrl}" target="_blank" class="btn-secondary">
                                <i class="fas fa-download"></i> Download
                            </a>
                        ` : ''}
                    </div>
                </div>
            `;
        });
        
        container.innerHTML = html;
    },
    
    loadSubmissions: async function(assignmentId) {
        const container = document.getElementById('submissionsContainer');
        if (!container) return;
        
        try {
            const doc = await db.collection('assignments').doc(assignmentId).get();
            const assignment = doc.data();
            
            if (!assignment) return;
            
            // Get all students in the class
            const studentsSnapshot = await db.collection('users')
                .where('role', '==', 'student')
                .where('class', '==', assignment.class)
                .get();
            
            const allStudents = studentsSnapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            
            const submissions = assignment.submissions || {};
            
            let html = `
                <div class="submissions-list">
                    <h3>Submitted (${Object.keys(submissions).length} students)</h3>
            `;
            
            // Display submitted students
            Object.values(submissions).forEach(submission => {
                const submitDate = new Date(submission.submittedAt?.toDate()).toLocaleString();
                html += `
                    <div class="submission-item submitted">
                        <div class="student-info">
                            <strong>${submission.studentName}</strong>
                            <span>${submission.studentUsername}</span>
                        </div>
                        <div class="submission-details">
                            <span>Submitted: ${submitDate}</span>
                            ${submission.fileUrl && submission.fileUrl !== '#' ? `
                                <a href="${submission.fileUrl}" download="${submission.fileName || 'submission'}" class="btn-mark" style="background: #3498db; color: white; text-decoration: none; display: flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 6px; font-size: 0.8rem;">
                                    <i class="fas fa-download"></i> Download File
                                </a>
                            ` : `
                                <span style="color: #95a5a6; font-style: italic;">No file uploaded</span>
                            `}
                        </div>
                    </div>
                `;
            });
            
            // Display not submitted students
            const notSubmitted = allStudents.filter(student => !submissions[student.id]);
            
            html += `
                    <h3 style="margin-top: 20px;">Not Submitted (${notSubmitted.length} students)</h3>
            `;
            
            notSubmitted.forEach(student => {
                html += `
                    <div class="submission-item not-submitted">
                        <div class="student-info">
                            <strong>${student.name}</strong>
                            <span>${student.username}</span>
                        </div>
                        <div class="submission-details">
                            <span style="color: #e74c3c; font-weight: 600;">Not Submitted</span>
                        </div>
                    </div>
                `;
            });
            
            html += '</div>';
            container.innerHTML = html;
            
        } catch (error) {
            console.error('Error loading submissions:', error);
            container.innerHTML = '<div class="empty-state">Error loading submissions</div>';
        }
    },
    
    toggleSubmission: async function(assignmentId, studentId, markAsSubmitted) {
        try {
            const assignmentRef = db.collection('assignments').doc(assignmentId);
            const assignmentDoc = await assignmentRef.get();
            const assignment = assignmentDoc.data();
            
            if (markAsSubmitted) {
                // Mark as submitted
                const studentDoc = await db.collection('users').doc(studentId).get();
                const student = studentDoc.data();
                
                await assignmentRef.update({
                    [`submissions.${studentId}`]: {
                        studentName: student.name,
                        studentUsername: student.username,
                        submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
                        fileName: 'Marked by staff',
                        fileUrl: '#',
                        status: 'marked'
                    }
                });
                
                meetingSystem.showToast('✅ Student marked as submitted', 'success');
            } else {
                // Mark as not submitted
                await assignmentRef.update({
                    [`submissions.${studentId}`]: firebase.firestore.FieldValue.delete()
                });
                
                meetingSystem.showToast('✅ Student marked as not submitted', 'success');
            }
            
            // Reload submissions
            this.loadSubmissions(assignmentId);
            
        } catch (error) {
            console.error('Error toggling submission:', error);
            meetingSystem.showToast('❌ Error updating submission status', 'error');
        }
    },
    
    downloadSubmittedList: function() {
        if (!this.currentAssignment) return;
        
        const submissions = this.currentAssignment.submissions || {};
        const submittedStudents = Object.values(submissions);
        
        const csvContent = this.generateStudentListCSV(submittedStudents, 'Submitted');
        this.downloadCSV(csvContent, `${this.currentAssignment.title}_submitted.csv`);
        
        meetingSystem.showToast('📥 Downloaded submitted list', 'success');
    },
    
    downloadNotSubmittedList: async function() {
        if (!this.currentAssignment) return;
        
        try {
            // Get all students in the class
            const studentsSnapshot = await db.collection('users')
                .where('role', '==', 'student')
                .where('class', '==', this.currentAssignment.class)
                .get();
            
            const allStudents = studentsSnapshot.docs.map(doc => doc.data());
            const submissions = this.currentAssignment.submissions || {};
            
            const notSubmitted = allStudents.filter(student => 
                !Object.values(submissions).find(sub => sub.studentUsername === student.username)
            );
            
            const csvContent = this.generateStudentListCSV(notSubmitted, 'Not Submitted');
            this.downloadCSV(csvContent, `${this.currentAssignment.title}_not_submitted.csv`);
            
            meetingSystem.showToast('📥 Downloaded not submitted list', 'success');
            
        } catch (error) {
            console.error('Error downloading not submitted list:', error);
            meetingSystem.showToast('❌ Error downloading list', 'error');
        }
    },
    
    generateStudentListCSV: function(students, status) {
        let csv = `Name,Register No,Status\n`;
        
        students.forEach(student => {
            csv += `"${student.studentName || student.name}","${student.studentUsername || student.username}","${status}"\n`;
        });
        
        return csv;
    },
    
    downloadCSV: function(csvContent, filename) {
        const blob = new Blob([csvContent], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    },
    
    deleteAssignment: async function(assignmentId) {
        if (confirm('Are you sure you want to delete this assignment? This action cannot be undone.')) {
            try {
                await databaseService.deleteAssignment(assignmentId);
                meetingSystem.showToast('✅ Assignment deleted successfully', 'success');
                this.loadStaffAssignments();
            } catch (error) {
                console.error('Error deleting assignment:', error);
                meetingSystem.showToast('❌ Error deleting assignment', 'error');
            }
        }
    }
};

// ===== MEETING SYSTEM =====
const meetingSystem = {
    currentStaffMember: null,

    setupMeetingModal: function() {
        const confirmBtn = document.getElementById('confirmMeet');
        if (confirmBtn) {
            confirmBtn.addEventListener('click', async () => {
                const purpose = document.getElementById('meetingPurpose').value.trim();
                if (purpose && this.currentStaffMember) {
                    try {
                        // Create meeting with proper structure
                        const meetingData = {
                            from: currentUser.id,
                            fromUserName: currentUser.name,
                            fromUserRole: currentUser.role,
                            to: this.currentStaffMember.id,
                            toUserName: this.currentStaffMember.name,
                            toUserRole: this.currentStaffMember.role,
                            purpose: purpose,
                            status: 'pending',
                            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                        };
                        
                        await databaseService.createMeetingRequest(meetingData);
                        
                        this.showToast('✅ Meeting request sent successfully!', 'success');
                        this.closeMeetModal();
                        document.getElementById('meetingPurpose').value = '';
                        
                    } catch (error) {
                        this.showToast('❌ Error sending meeting request: ' + error.message, 'error');
                    }
                } else {
                    this.showToast('⚠️ Please enter a purpose for the meeting.', 'warning');
                }
            });
        }
    },

    openMeetModal: function(staff) {
        this.currentStaffMember = staff;
        const meetStaffName = document.getElementById('meetStaffName');
        const meetModal = document.getElementById('meetModal');
        
        if (meetStaffName) meetStaffName.textContent = `Request Meeting with ${staff.name}`;
        if (meetModal) meetModal.style.display = 'flex';
        
        const meetingPurpose = document.getElementById('meetingPurpose');
        if (meetingPurpose) {
            meetingPurpose.value = '';
            meetingPurpose.focus();
        }
    },

    closeMeetModal: function() {
        const meetModal = document.getElementById('meetModal');
        if (meetModal) meetModal.style.display = 'none';
        this.currentStaffMember = null;
    },

    showToast: function(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = 'notification-toast';
        toast.style.background = type === 'error' ? 'linear-gradient(135deg, #e74c3c 0%, #c0392b 100%)' : 
                              type === 'warning' ? 'linear-gradient(135deg, #f39c12 0%, #e67e22 100%)' :
                              'linear-gradient(135deg, #6a11cb 0%, #2575fc 100%)';
        
        toast.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                <div style="flex: 1;">
                    <p style="margin: 0; font-size: 0.9rem; opacity: 0.9;">${message}</p>
                </div>
                <button onclick="this.parentElement.parentElement.remove()" 
                        style="background: none; border: none; color: white; font-size: 1.2rem; cursor: pointer; margin-left: 10px; padding: 0; width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                    ×
                </button>
            </div>
        `;
        
        document.body.appendChild(toast);
        
        // Auto remove after 5 seconds
        setTimeout(() => {
            if (toast.parentElement) {
                toast.style.animation = 'slideOutRight 0.3s ease';
                setTimeout(() => toast.remove(), 300);
            }
        }, 5000);
    }
};

// ===== ENHANCED MEETING RESPONSE HANDLER =====
async function handleMeetingResponse(meetingId, response) {
    try {
        if (response === 'approved') {
            // Show time selection modal for approval
            showTimeSelectionModal(meetingId);
        } else if (response === 'denied') {
            // Show reason input modal for denial
            showReasonInputModal(meetingId);
        }
    } catch (error) {
        meetingSystem.showToast('❌ Error processing meeting request: ' + error.message, 'error');
    }
}

// Show time selection modal for approved meetings
function showTimeSelectionModal(meetingId) {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.display = 'flex';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 400px;">
            <span class="close" onclick="this.parentElement.parentElement.remove()">&times;</span>
            <h2>Schedule Meeting</h2>
            <p style="margin-bottom: 15px; color: var(--text-secondary);">Please select a date and time for the meeting:</p>
            
            <div style="margin-bottom: 15px;">
                <label style="display: block; margin-bottom: 8px; font-weight: 500;">Meeting Date:</label>
                <input type="date" id="meetingDate" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 6px;">
            </div>
            
            <div style="margin-bottom: 20px;">
                <label style="display: block; margin-bottom: 8px; font-weight: 500;">Meeting Time:</label>
                <input type="time" id="meetingTime" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 6px;">
            </div>
            
            <div style="display: flex; gap: 10px;">
                <button id="confirmMeetingTime" class="btn-primary" style="flex: 1;">Confirm Schedule</button>
                <button onclick="this.parentElement.parentElement.parentElement.remove()" class="btn-secondary" style="flex: 1;">Cancel</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    
    // Set minimum date to today
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('meetingDate').min = today;
    
    document.getElementById('confirmMeetingTime').addEventListener('click', async () => {
        const date = document.getElementById('meetingDate').value;
        const time = document.getElementById('meetingTime').value;
        
        if (!date || !time) {
            meetingSystem.showToast('⚠️ Please select both date and time', 'warning');
            return;
        }
        
        const meetingDateTime = `${date}T${time}`;
        
        try {
            await databaseService.updateMeetingStatus(meetingId, 'approved', meetingDateTime);
            modal.remove();
            meetingSystem.showToast('✅ Meeting scheduled successfully!', 'success');
            updateAlerts();
        } catch (error) {
            meetingSystem.showToast('❌ Error scheduling meeting: ' + error.message, 'error');
        }
    });
    
    // Close modal when clicking outside
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// Show reason input modal for denied meetings
function showReasonInputModal(meetingId) {
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.display = 'flex';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 400px;">
            <span class="close" onclick="this.parentElement.parentElement.remove()">&times;</span>
            <h2>Deny Meeting Request</h2>
            <p style="margin-bottom: 15px; color: var(--text-secondary);">Please provide a reason for denying this meeting request:</p>
            
            <div style="margin-bottom: 20px;">
                <label style="display: block; margin-bottom: 8px; font-weight: 500;">Reason for Denial:</label>
                <textarea id="denialReason" placeholder="Enter reason for denying the meeting..." rows="4" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 6px; resize: vertical;"></textarea>
            </div>
            
            <div style="display: flex; gap: 10px;">
                <button id="confirmDenial" class="btn-primary" style="flex: 1; background: #e74c3c;">Confirm Denial</button>
                <button onclick="this.parentElement.parentElement.parentElement.remove()" class="btn-secondary" style="flex: 1;">Cancel</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    
    document.getElementById('confirmDenial').addEventListener('click', async () => {
        const reason = document.getElementById('denialReason').value.trim();
        
        if (!reason) {
            meetingSystem.showToast('⚠️ Please provide a reason for denial', 'warning');
            return;
        }
        
        try {
            await databaseService.updateMeetingStatus(meetingId, 'denied', reason);
            modal.remove();
            meetingSystem.showToast('✅ Meeting request denied', 'success');
            updateAlerts();
        } catch (error) {
            meetingSystem.showToast('❌ Error denying meeting: ' + error.message, 'error');
        }
    });
    
    // Close modal when clicking outside
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// ===== SETUP FUNCTIONS =====
function setupLoginForm() {
    const loginForm = document.getElementById("loginForm");
    if (!loginForm) {
        console.error('❌ Login form not found');
        return;
    }
    
    loginForm.addEventListener("submit", async e => {
        e.preventDefault();
        const username = document.getElementById("username").value.trim();
        const password = document.getElementById("password").value;
        const role = document.getElementById("role").value;

        if (!username || !password || !role) {
            document.getElementById("loginError").textContent = 'Please fill in all fields';
            document.getElementById("loginError").style.display = "block";
            return;
        }

        // Show loading state
        const submitBtn = document.getElementById('loginBtn');
        const originalText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> LOGGING IN...';
        submitBtn.disabled = true;

        try {
            currentUser = await authService.login(username, password, role);
            
            document.getElementById("loginPage").style.display = "none";
            document.getElementById("appPage").classList.remove("hidden");
            setupDashboard();
            document.getElementById("loginError").style.display = "none";
            
            console.log('🎉 Login successful, dashboard setup complete');
        } catch (error) {
            document.getElementById("loginError").textContent = error.message;
            document.getElementById("loginError").style.display = "block";
            console.error('❌ Login failed:', error);
        } finally {
            // Reset button state
            submitBtn.innerHTML = originalText;
            submitBtn.disabled = false;
        }
    });
}

function setupDashboard() {
    const navList = document.getElementById("navList");
    if (!navList) {
        console.error('❌ Navigation list not found');
        return;
    }
    
    // Add Assignments link for all users
    const assignmentsLink = '<li><a href="#" class="nav-link" data-page="assignments">Assignments</a></li>';
    
    // Add Admin link for HOD
    const adminLink = currentUser.role === 'hod' ? 
        '<li><a href="#" class="nav-link" data-page="admin">Admin Panel</a></li>' : '';
    
    navList.innerHTML = `
        <li><a href="#" class="nav-link active" data-page="home">Home</a></li>
        <li><a href="#" class="nav-link" data-page="timetable">Timetable</a></li>
        ${assignmentsLink}
        <li><a href="#" class="nav-link" data-page="alert">Alerts</a></li>
        <li><a href="#" class="nav-link" data-page="profile">Profile</a></li>
        <li><a href="#" class="nav-link" data-page="settings">Settings</a></li>
        ${adminLink}
        <li><a href="#" id="logoutBtn" style="color: #ff6b6b;"><i class="fas fa-sign-out-alt"></i> Logout</a></li>
    `;

    // Update welcome message
    const welcomeTitle = document.getElementById("welcomeTitle");
    const roleInfo = document.getElementById("roleInfo");
    if (welcomeTitle) welcomeTitle.textContent = `Welcome, ${currentUser.name}`;
    if (roleInfo) roleInfo.textContent = `${currentUser.role.toUpperCase()} - ${currentUser.dept}`;

    setupNav();
    setupSettings();
    renderProfile();
    renderStaffList();
    updateAlerts();
    renderTimetable();

    // Initialize components
    meetingSystem.setupMeetingModal();
    realTimeService.setupRealtimeListeners(currentUser);
    
    // Initialize timetable editor for staff and HOD
    if (currentUser.role === 'staff' || currentUser.role === 'hod') {
        timetableEditor.init();
    }
    
    // Initialize assignments system for all users
    assignmentsSystem.init();
    
    if (currentUser.role === 'hod') {
        adminPanel.init();
    }

    // Logout handler
    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) {
        logoutBtn.addEventListener("click", async (e) => {
            e.preventDefault();
            if (confirm('Are you sure you want to logout?')) {
                await authService.logout();
                location.reload();
            }
        });
    }
    
    console.log('✅ Dashboard setup complete for user:', currentUser.name);
}

// ===== NAVIGATION =====
function setupNav() {
    document.querySelectorAll(".nav-link").forEach(link => {
        link.addEventListener("click", e => {
            e.preventDefault();
            const targetPage = link.dataset.page;
            
            // Hide all pages
            document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
            
            // Remove active class from all links
            document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));
            
            // Show target page and set active link
            link.classList.add("active");
            const targetElement = document.getElementById(targetPage + "Page");
            if (targetElement) {
                targetElement.classList.remove("hidden");
            }
            
            // Refresh specific pages when navigated to
            if (targetPage === 'alert') {
                updateAlerts();
            } else if (targetPage === 'admin' && currentUser.role === 'hod') {
                adminPanel.loadUsersTable();
            } else if (targetPage === 'home') {
                renderStaffList();
            } else if (targetPage === 'timetable') {
                renderTimetable();
            } else if (targetPage === 'assignments') {
                assignmentsSystem.showAssignmentsPage();
            }
            
            console.log('Navigated to:', targetPage);
        });
    });
}

// ===== PROFILE PAGE =====
function renderProfile() {
    const box = document.getElementById("profileContainer");
    if (!box || !currentUser) return;
    
    // Determine designation based on role
    let designation = '';
    let designationClass = '';
    
    switch(currentUser.role) {
        case 'student':
            designation = 'Student';
            designationClass = 'student';
            break;
        case 'staff':
            designation = currentUser.designation || 'Faculty Member';
            designationClass = 'staff';
            break;
        case 'hod':
            designation = currentUser.designation || 'Head of Department';
            designationClass = 'hod';
            break;
        default:
            designation = 'User';
            designationClass = 'student';
    }
    
    // Different profile content for students vs staff/HOD
    let profileContent = '';
    
    if (currentUser.role === 'student') {
        // Student profile with Register No and Academic Year
        profileContent = `
            <div class="profile-box">
                <img src="${currentUser.photo}" alt="profile" onerror="this.src='https://i.pravatar.cc/150?img=1'">
                <h2>${currentUser.name}</h2>
                <div class="profile-designation ${designationClass}">${designation}</div>
                <p><b>Register No:</b> ${currentUser.username}</p>
                <p><b>Department:</b> ${currentUser.dept}</p>
                <p><b>Academic Year:</b> ${currentUser.year}</p>
                <p><b>Blood Group:</b> ${currentUser.blood}</p>
                
            </div>
        `;
    } else {
        // Staff/HOD profile without Register No and Academic Year
        profileContent = `
            <div class="profile-box">
                <img src="${currentUser.photo}" alt="profile" onerror="this.src='https://i.pravatar.cc/150?img=1'">
                <h2>${currentUser.name}</h2>
                <div class="profile-designation ${designationClass}">${designation}</div>
                <p><b>Department:</b> ${currentUser.dept}</p>
                <p><b>Blood Group:</b> ${currentUser.blood}</p>
                <p><b>Role:</b> <span class="role-badge ${currentUser.role}">${currentUser.role.toUpperCase()}</span></p>
                ${getStatusDisplay()}
            </div>
        `;
    }
    
    box.innerHTML = profileContent;
    
    console.log('✅ Profile rendered for user:', currentUser.name);
}

// Helper function for status display
function getStatusDisplay() {
    if (currentUser.role === 'staff' || currentUser.role === 'hod') {
        return `<p><b>Current Status:</b> <span id="currentStatus" style="color: ${currentUser.status === 'busy' ? '#e74c3c' : '#27ae60'}; font-weight: 600;">${currentUser.status || 'available'}</span></p>`;
    }
    return '';
}

// ===== STAFF LIST (HOME PAGE) - ENHANCED DUPLICATE REMOVAL =====
async function renderStaffList() {
    const container = document.getElementById("staffContainer");
    if (!container) return;
    
    container.innerHTML = "<p style='text-align: center; padding: 40px; color: var(--text-secondary);'>Loading staff directory...</p>";

    try {
        const staff = await databaseService.getUsersByRole('staff');
        const hod = await databaseService.getUsersByRole('hod');
        
        // Combine all staff and HOD
        const allStaff = [...staff, ...hod];
        
        // Enhanced duplicate removal: Remove duplicates by username AND name
        const uniqueStaffMap = new Map();
        
        allStaff.forEach(staffMember => {
            // Create a unique key using both ID and username to catch more duplicates
            const uniqueKey = `${staffMember.id}-${staffMember.username}`;
            
            // Only add if not current user
            if (staffMember.id !== currentUser.id) {
                uniqueStaffMap.set(uniqueKey, staffMember);
            }
        });
        
        const displayStaff = Array.from(uniqueStaffMap.values());

        if (displayStaff.length === 0) {
            container.innerHTML = '<p style="text-align: center; color: var(--text-secondary); padding: 40px; font-style: italic;">No staff members found in the directory.</p>';
            return;
        }

        container.innerHTML = '';
        displayStaff.forEach(staffMember => {
            const status = staffMember.status || 'available';
            const statusColor = status === 'busy' ? '#e74c3c' : 
                              status === 'offline' ? '#95a5a6' : '#27ae60';
            const statusText = status === 'busy' ? 'Busy' : 
                             status === 'offline' ? 'Offline' : 'Available';
            
            const card = document.createElement("div");
            card.className = "staff-card";
            card.innerHTML = `
                <img src="${staffMember.photo}" alt="${staffMember.name}" onerror="this.src='https://i.pravatar.cc/150?img=1'">
                <h3>${staffMember.name}</h3>
                <p style="color: var(--primary-color); font-weight: 600; font-size: 0.9rem;">${staffMember.designation || 'Faculty'}</p>
                <p>${staffMember.dept}</p>
                <p><small style="color: ${statusColor}; font-weight: 500;">Status: ${statusText}</small></p>
                ${staffMember.timetable || timetableData[staffMember.name] ? '<button class="viewTimetable" style="margin: 5px;"><i class="fas fa-calendar-alt"></i> View Timetable</button>' : ''}
                ${currentUser.role === 'student' || 
                  (currentUser.role === 'staff' && staffMember.role === 'hod') || 
                  (currentUser.role === 'hod' && staffMember.role === 'staff') ? 
                  '<button class="meetStaff" style="margin: 5px;"><i class="fas fa-handshake"></i> Request Meeting</button>' : ''}
            `;

            const timetableButton = card.querySelector(".viewTimetable");
            if (timetableButton) {
                timetableButton.addEventListener("click", () => {
                    openTimetable(staffMember);
                });
            }

            // Enable meeting requests for: student→anyone, staff→HOD, HOD→staff
            const meetButton = card.querySelector(".meetStaff");
            if (meetButton) {
                meetButton.addEventListener("click", () => {
                    meetingSystem.openMeetModal(staffMember);
                });
            }

            container.appendChild(card);
        });
        
        console.log('✅ Staff list rendered with', displayStaff.length, 'unique staff members');
        console.log('📊 Staff details:', displayStaff.map(s => ({ name: s.name, username: s.username, role: s.role })));
    } catch (error) {
        console.error('Error rendering staff list:', error);
        container.innerHTML = '<p style="text-align: center; color: var(--text-secondary); padding: 40px;">Error loading staff directory. Please check console.</p>';
    }
}

// ===== TIMETABLE FUNCTIONS WITH MERGED PERIODS SUPPORT =====
function renderTimetable() {
    const container = document.getElementById("timetableContainer");
    if (!container) return;
    
    // Check if current user has a timetable
    const userTimetable = timetableData[currentUser.name];
    
    if (!userTimetable) {
        container.innerHTML = `
            <div class="timetable-container">
                <div class="timetable-header">
                    <h2>My Timetable</h2>
                    <p>No timetable available for ${currentUser.name}</p>
                </div>
            </div>
        `;
        return;
    }
    
    let html = generateTimetableHTML(userTimetable, true);
    
    // Add edit button for staff and HOD
    if (currentUser.role === 'staff' || currentUser.role === 'hod') {
        const editButton = `
            <div class="timetable-actions">
                <button id="editTimetableBtn" class="btn-primary">
                    <i class="fas fa-edit"></i> Edit Timetable
                </button>
            </div>
        `;
        html = html.replace('</div>', `</div>${editButton}`);
    }
    
    container.innerHTML = html;
    
    // Add event listener for edit button
    const editBtn = document.getElementById('editTimetableBtn');
    if (editBtn) {
        editBtn.addEventListener('click', () => {
            timetableEditor.openEditModal();
        });
    }
}

// Generate timetable HTML matching the image structure with merged periods
function generateTimetableHTML(staffData, isCurrentUser = false) {
    const { name, timetable, subjects } = staffData;
    
    let html = `
        <div class="timetable-container">
            <div class="timetable-header">
                <h2>${isCurrentUser ? 'My Timetable' : name + "'s Timetable"}</h2>
                <p>${isCurrentUser ? 'Your personal timetable' : 'Timetable for ' + name}</p>
            </div>
            
            <div class="timetable-legend">
                <div class="legend-item">
                    <div class="legend-color legend-computer-org"></div>
                    <span>Computer Organisation</span>
                </div>
                <div class="legend-item">
                    <div class="legend-color legend-lab"></div>
                    <span>Lab Sessions</span>
                </div>
                <div class="legend-item">
                    <div class="legend-color legend-arvr"></div>
                    <span>AR/VR Lab</span>
                </div>
                <div class="legend-item">
                    <div class="legend-color legend-seminar"></div>
                    <span>Seminar</span>
                </div>
                <div class="legend-item">
                    <div class="legend-color legend-break"></div>
                    <span>Break</span>
                </div>
                <div class="legend-item">
                    <div class="legend-color legend-lunch"></div>
                    <span>Lunch</span>
                </div>
                <div class="legend-item">
                    <div class="legend-color legend-merged"></div>
                    <span>Merged Periods</span>
                </div>
            </div>
            
            <div class="timetable-scroll-container">
                <table class="timetable timetable-full">
                    <thead>
                        <tr>
                            <th class="day-header">DAYS</th>
                            <th>I<br><span class="period-time">8:30 AM - 9:25 AM</span></th>
                            <th>II<br><span class="period-time">9:25 AM - 10:20 AM</span></th>
                            <th>III<br><span class="period-time">10:30 AM - 11:25 AM</span></th>
                            <th>IV<br><span class="period-time">11:25 AM - 12:20 PM</span></th>
                            <th>LUNCH</th>
                            <th>V<br><span class="period-time">1:30 PM - 2:15 PM</span></th>
                            <th>VI<br><span class="period-time">2:15 PM - 3:05 PM</span></th>
                            <th>VII<br><span class="period-time">3:05 PM - 4:00 PM</span></th>
                        </tr>
                    </thead>
                    <tbody>
    `;
    
    // Generate rows for each day
    timetable.forEach(daySchedule => {
        html += `<tr>`;
        html += `<td class="day-header">${daySchedule.day}</td>`;
        
        let skipCount = 0;
        
        daySchedule.periods.forEach((period, index) => {
            // Skip hidden periods (duplicates for merged periods)
            if (period.hidden) {
                return;
            }
            
            // Handle merged periods
            if (period.merged) {
                const colspan = period.originalPeriods ? period.originalPeriods.length : 2;
                const subjectClass = getSubjectClass(period.subject) + ' merged-period';
                const isEmpty = !period.subject && !period.class;
                
                html += `<td class="${subjectClass}" colspan="${colspan}">`;
                if (!isEmpty) {
                    html += `
                        <div class="period-content">
                            <div class="subject">${period.subject}</div>
                            <div class="class">${period.class}</div>
                            <div class="merged-info">Merged Period (${colspan} periods)</div>
                            <div class="time">${period.time}</div>
                        </div>
                    `;
                }
                html += `</td>`;
                
                skipCount = colspan - 1;
            } 
            // Handle lunch period (period index 4 in original array)
            else if (index === 4 - (daySchedule.periods.filter((p, i) => i < index && p.hidden).length)) {
                html += `<td class="subject-lunch" colspan="1">
                    <div class="period-content">
                        <div class="subject">LUNCH</div>
                        <div class="class">BREAK</div>
                    </div>
                </td>`;
            }
            // Handle regular periods
            else if (skipCount === 0) {
                const subjectClass = getSubjectClass(period.subject);
                const isEmpty = !period.subject && !period.class;
                
                html += `<td class="${subjectClass} ${isEmpty ? 'empty-period' : ''}">`;
                if (!isEmpty) {
                    html += `
                        <div class="period-content">
                            <div class="subject">${period.subject}</div>
                            <div class="class">${period.class}</div>
                        </div>
                    `;
                } else {
                    html += `<div class="empty-period">-</div>`;
                }
                html += `</td>`;
            } else {
                skipCount--;
            }
        });
        
        html += `</tr>`;
    });
    
    html += `
                    </tbody>
                </table>
            </div>
        </div>
    `;
    
    return html;
}

// Get CSS class for subject
function getSubjectClass(subject) {
    if (!subject) return '';
    
    const subjectMap = {
        'AIML': 'subject-computer-org',
        'COMPUTER ORGANISATION': 'subject-computer-org',
        'COMPUTER ORGANISATION LAB': 'subject-lab',
        'ARVR AND METAVERSE LAB': 'subject-arvr',
        'ARVR AND METAVERSE': 'subject-arvr',
        'SEMINAR': 'subject-seminar',
        'WEB ESSENTIALS': 'subject-web',
        'WEB ESSENTIALS LAB': 'subject-web-lab',
        'DATA STRUCTURES': 'subject-ds',
        'DATA STRUCTURES LAB': 'subject-ds-lab',
        'PYTHON PROGRAMMING': 'subject-python',
        'PYTHON PROGRAMMING LAB': 'subject-python-lab',
        'HUMAN VALUES AND ETHICS': 'subject-hve',
        'COMPILER DESIGN': 'subject-compiler',
        'FOUNDATION OF DATA SCIENCE': 'subject-fds',
        'FOUNDATION OF DATA SCIENCE LAB': 'subject-fds-lab',
        'BIG DATA ANALYTICS': 'subject-bda',
        'CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES': 'subject-crypto',
        'CRYPTOGRAPHY AND BLOCKCHAIN TECHNOLOGIES LAB': 'subject-crypto-lab',
        'OBJECT ORIENTED PROGRAMMING': 'subject-oop',
        'OBJECT ORIENTED PROGRAMMING LAB': 'subject-oop-lab',
        'SOFTWARE ENGINEERING': 'subject-se',
        'IOT LAB': 'subject-iot-lab',
        'IOT': 'subject-iot',
        'LIBRARY': 'subject-library',
        'PD LAB': 'subject-pd-lab',
        'PD': 'subject-pd',
        'CYBER SECURITY': 'subject-cyber',
        'MINI PROJECT': 'subject-mini-project',
        'C PROGRAMMING AND DATA STRUCTURES': 'subject-c',
        'C PROGRAMMING AND DATA STRUCTURES LAB': 'subject-c-lab',
        'GAME DEVELOPMENT': 'subject-game-dev',
        'DESIGN THINKING': 'subject-design-thinking',
        'BREAK': 'subject-break',
        'LUNCH': 'subject-lunch'
    };
    
    return subjectMap[subject] || '';
}

// Enhanced timetable modal function
function openTimetable(staff) {
    meetingSystem.closeMeetModal();
    const modal = document.getElementById("modal");
    
    // Check if we have specific timetable data for this staff
    const staffTimetable = timetableData[staff.name];
    
    if (!staffTimetable || !staffTimetable.timetable || staffTimetable.timetable.length === 0) {
        modal.querySelector('.modal-content').innerHTML = `
            <span id="closeBtn" class="close">&times;</span>
            <div class="timetable-container">
                <div class="timetable-header">
                    <h2>${staff.name}'s Timetable</h2>
                    <p>No timetable available for ${staff.name}</p>
                </div>
            </div>
        `;
    } else {
        let modalContent = generateTimetableHTML(staffTimetable, false);
        
        // Add edit button if current user is viewing their own timetable or is HOD
        if ((currentUser.id === staff.id && (currentUser.role === 'staff' || currentUser.role === 'hod')) || 
            currentUser.role === 'hod') {
            const editButton = `
                <div class="timetable-actions" style="margin: 20px 0; text-align: center;">
                    <button onclick="timetableEditor.openEditModal(${JSON.stringify(staff).replace(/"/g, '&quot;')})" 
                            class="btn-primary">
                        <i class="fas fa-edit"></i> Edit Timetable
                    </button>
                </div>
            `;
            modalContent = modalContent.replace('</div>', `</div>${editButton}`);
        }
        
        modal.querySelector('.modal-content').innerHTML = `
            <span id="closeBtn" class="close">&times;</span>
            ${modalContent}
        `;
    }
    
    // Re-attach close button event
    const closeBtn = document.getElementById("closeBtn");
    if (closeBtn) {
        closeBtn.onclick = () => closeModal(modal);
    }
    
    if (modal) modal.style.display = "flex";
    console.log('Timetable opened for:', staff.name);
}

// ===== REAL-TIME LISTENERS =====
const realTimeService = {
    setupRealtimeListeners: function(user) {
        if (!user || !db) {
            console.log('❌ Cannot setup real-time listeners: user or db not available');
            return;
        }
        
        try {
            console.log('🔔 Setting up real-time listeners for user:', user.id);
            
            // Listen for new meetings (for staff/HOD)
            if (user.role !== 'student') {
                db.collection('meetings')
                    .where('to', '==', user.id)
                    .where('status', '==', 'pending')
                    .onSnapshot((snapshot) => {
                        snapshot.docChanges().forEach((change) => {
                            if (change.type === 'added') {
                                const meeting = change.doc.data();
                                console.log('📅 New meeting request received:', meeting);
                                // Update alerts if alerts page is visible
                                const alertPage = document.getElementById('alertPage');
                                if (alertPage && !alertPage.classList.contains('hidden')) {
                                    updateAlerts();
                                }
                                // Show notification
                                this.showNotificationAlert({
                                    message: `New meeting request from ${meeting.fromUserName}`,
                                    type: 'meeting'
                                });
                            }
                        });
                    }, (error) => {
                        console.error('Meeting listener error:', error);
                    });
            }
            
            // Listen for new notifications
            db.collection('notifications')
                .where('toUserId', '==', user.id)
                .where('read', '==', false)
                .onSnapshot((snapshot) => {
                    snapshot.docChanges().forEach((change) => {
                        if (change.type === 'added') {
                            const notification = change.doc.data();
                            console.log('📩 New notification received:', notification);
                            this.showNotificationAlert(notification);
                        }
                    });
                    
                    // Update alerts page if it's visible
                    const alertPage = document.getElementById('alertPage');
                    if (alertPage && !alertPage.classList.contains('hidden')) {
                        updateAlerts();
                    }
                }, (error) => {
                    console.error('Notification listener error:', error);
                });
                
        } catch (error) {
            console.error('Error setting up real-time listeners:', error);
        }
    },

    showNotificationAlert: function(notification) {
        // Create toast notification
        const toast = document.createElement('div');
        toast.className = 'notification-toast';
        
        const message = notification.message || `New ${notification.type} alert`;
        
        toast.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                <div style="flex: 1;">
                    <strong style="display: block; margin-bottom: 5px; font-size: 1rem;">📩 New Alert!</strong>
                    <p style="margin: 0; font-size: 0.9rem; opacity: 0.9;">${message}</p>
                </div>
                <button onclick="this.parentElement.parentElement.remove()" 
                        style="background: none; border: none; color: white; font-size: 1.2rem; cursor: pointer; margin-left: 10px; padding: 0; width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                    ×
                </button>
            </div>
        `;
        
        document.body.appendChild(toast);
        
        // Auto remove after 6 seconds
        setTimeout(() => {
            if (toast.parentElement) {
                toast.style.animation = 'slideOutRight 0.3s ease';
                setTimeout(() => toast.remove(), 300);
            }
        }, 6000);
    }
};

// ===== ADMIN PANEL (HOD ONLY) =====
const adminPanel = {
    currentEditingUser: null,

    init: async function() {
        if (currentUser && currentUser.role === 'hod') {
            console.log('👨‍💼 Initializing admin panel for HOD');
            await this.loadUsersTable();
            this.setupEditModal();
            this.setupAddModal();
        }
    },

    setupEditModal: function() {
        const editModal = document.getElementById('editUserModal');
        const closeBtn = document.getElementById('editUserCloseBtn');
        const saveBtn = document.getElementById('saveUserChanges');

        if (closeBtn) {
            closeBtn.onclick = () => this.closeEditModal();
        }

        if (saveBtn) {
            saveBtn.addEventListener('click', () => this.saveUserChanges());
        }

        window.addEventListener('click', (e) => {
            if (e.target === editModal) {
                this.closeEditModal();
            }
        });
    },

    setupAddModal: function() {
        const addModal = document.getElementById('addUserModal');
        const closeBtn = document.getElementById('addUserCloseBtn');
        const saveBtn = document.getElementById('saveNewUser');

        if (closeBtn) {
            closeBtn.onclick = () => this.closeAddModal();
        }

        if (saveBtn) {
            saveBtn.addEventListener('click', () => this.saveNewUser());
        }

        window.addEventListener('click', (e) => {
            if (e.target === addModal) {
                this.closeAddModal();
            }
        });
    },

    openEditModal: async function(userId) {
        this.currentEditingUser = userId;
        const editModal = document.getElementById('editUserModal');
        
        if (editModal) {
            editModal.style.display = 'flex';
            
            try {
                // Load user data
                const userDoc = await db.collection('users').doc(userId).get();
                if (userDoc.exists) {
                    const userData = userDoc.data();
                    
                    // Populate form fields
                    document.getElementById('editUserNameInput').value = userData.name || '';
                    document.getElementById('editUserUsernameInput').value = userData.username || '';
                    document.getElementById('editUserRoleSelect').value = userData.role || 'student';
                    document.getElementById('editUserDeptInput').value = userData.dept || 'CSE';
                    
                    // Update modal title
                    const editUserName = document.getElementById('editUserName');
                    if (editUserName) {
                        editUserName.textContent = `Editing: ${userData.name}`;
                    }
                }
            } catch (error) {
                console.error('Error loading user data:', error);
                meetingSystem.showToast('❌ Error loading user data', 'error');
            }
        }
    },

    closeEditModal: function() {
        const editModal = document.getElementById('editUserModal');
        if (editModal) {
            editModal.style.display = 'none';
            this.currentEditingUser = null;
            
            // Clear form fields
            document.getElementById('editUserNameInput').value = '';
            document.getElementById('editUserUsernameInput').value = '';
            document.getElementById('editUserRoleSelect').value = 'student';
            document.getElementById('editUserDeptInput').value = 'CSE';
        }
    },

    openAddModal: function() {
        const addModal = document.getElementById('addUserModal');
        if (addModal) {
            addModal.style.display = 'flex';
            
            // Clear form fields
            document.getElementById('addUserNameInput').value = '';
            document.getElementById('addUserUsernameInput').value = '';
            document.getElementById('addUserPasswordInput').value = '';
            document.getElementById('addUserRoleSelect').value = 'student';
            document.getElementById('addUserDeptInput').value = 'CSE';
            document.getElementById('addUserYearInput').value = '';
            document.getElementById('addUserBloodInput').value = '';
            
            // Focus on first field
            document.getElementById('addUserNameInput').focus();
        }
    },

    closeAddModal: function() {
        const addModal = document.getElementById('addUserModal');
        if (addModal) {
            addModal.style.display = 'none';
        }
    },

    saveUserChanges: async function() {
        if (!this.currentEditingUser) return;

        try {
            const updates = {
                name: document.getElementById('editUserNameInput').value.trim(),
                username: document.getElementById('editUserUsernameInput').value.trim(),
                role: document.getElementById('editUserRoleSelect').value,
                dept: document.getElementById('editUserDeptInput').value.trim()
            };

            // Validate inputs
            if (!updates.name || !updates.username || !updates.dept) {
                meetingSystem.showToast('⚠️ Please fill in all fields', 'warning');
                return;
            }

            await databaseService.updateUser(this.currentEditingUser, updates);
            meetingSystem.showToast('✅ User updated successfully!', 'success');
            this.closeEditModal();
            await this.loadUsersTable();
            
        } catch (error) {
            console.error('Error saving user changes:', error);
            meetingSystem.showToast('❌ Error saving changes: ' + error.message, 'error');
        }
    },

    saveNewUser: async function() {
        try {
            const userData = {
                name: document.getElementById('addUserNameInput').value.trim(),
                username: document.getElementById('addUserUsernameInput').value.trim(),
                password: document.getElementById('addUserPasswordInput').value,
                role: document.getElementById('addUserRoleSelect').value,
                dept: document.getElementById('addUserDeptInput').value.trim(),
                year: document.getElementById('addUserYearInput').value.trim(),
                blood: document.getElementById('addUserBloodInput').value.trim(),
                photo: 'https://i.pravatar.cc/150?img=' + Math.floor(Math.random() * 70),
                status: 'available',
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            // Validate inputs
            if (!userData.name || !userData.username || !userData.password || !userData.dept) {
                meetingSystem.showToast('⚠️ Please fill in all required fields', 'warning');
                return;
            }

            if (userData.password.length < 3) {
                meetingSystem.showToast('⚠️ Password must be at least 3 characters', 'warning');
                return;
            }

            // Check if username already exists
            const usersRef = db.collection('users');
            const snapshot = await usersRef.where('username', '==', userData.username).get();
            
            if (!snapshot.empty) {
                meetingSystem.showToast('⚠️ Username already exists', 'warning');
                return;
            }

            // Add user to database
            await databaseService.addUser(userData);
            meetingSystem.showToast('✅ User added successfully!', 'success');
            this.closeAddModal();
            await this.loadUsersTable();
            
        } catch (error) {
            console.error('Error adding new user:', error);
            meetingSystem.showToast('❌ Error adding user: ' + error.message, 'error');
        }
    },

    loadUsersTable: async function() {
        const tableBody = document.querySelector('#adminUsersTable tbody');
        if (!tableBody) return;
        
        tableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">Loading users...</td></tr>';

        try {
            const allUsers = await databaseService.getAllUsers();
            tableBody.innerHTML = '';

            if (allUsers.length === 0) {
                tableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">No users found in database. Use migrate.html to add users.</td></tr>';
                return;
            }

            allUsers.forEach(user => {
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td>
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <img src="${user.photo}" alt="${user.name}" 
                                 style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid var(--primary-color);"
                                 onerror="this.src='https://i.pravatar.cc/150?img=1'">
                            ${user.name}
                        </div>
                    </td>
                    <td>${user.username}</td>
                    <td><span class="role-badge ${user.role}">${user.role.toUpperCase()}</span></td>
                    <td>${user.dept}</td>
                    <td>
                        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                            <button onclick="adminPanel.editUser('${user.id}')" class="btn-primary" style="padding: 6px 12px; font-size: 0.8rem;">Edit</button>
                            ${user.role !== 'hod' ? `<button onclick="adminPanel.deleteUser('${user.id}', '${user.name}')" class="btn-secondary" style="padding: 6px 12px; font-size: 0.8rem;">Delete</button>` : ''}
                        </div>
                    </td>
                `;
                tableBody.appendChild(row);
            });
            
            console.log('✅ Admin users table loaded with', allUsers.length, 'users');
        } catch (error) {
            console.error('Error loading users table:', error);
            tableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: #e74c3c;">Error loading users. Please check console.</td></tr>';
        }
    },

    addUser: function() {
        this.openAddModal();
    },

    editUser: function(userId) {
        this.openEditModal(userId);
    },

    deleteUser: async function(userId, userName) {
        if (confirm(`🗑️ Are you sure you want to delete user:\n"${userName}"?\n\nThis action cannot be undone.`)) {
            try {
                await databaseService.deleteUser(userId);
                meetingSystem.showToast(`✅ User "${userName}" deleted successfully`, 'success');
                await this.loadUsersTable();
                
            } catch (error) {
                meetingSystem.showToast('❌ Error deleting user: ' + error.message, 'error');
            }
        }
    },

    exportUsers: async function() {
        try {
            const allUsers = await databaseService.getAllUsers();
            const dataStr = JSON.stringify(allUsers, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `unilink_users_${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            
            meetingSystem.showToast(`📊 Exported ${allUsers.length} users successfully!`, 'success');
        } catch (error) {
            meetingSystem.showToast('❌ Error exporting users: ' + error.message, 'error');
        }
    }
};

// ===== ALERTS PAGE =====
async function updateAlerts() {
    const alertList = document.getElementById("alertsContainer");
    if (!alertList) return;
    
    alertList.innerHTML = "<div class='loading'>Loading alerts...</div>";

    try {
        const notifications = await databaseService.getNotificationsForUser(currentUser.id);
        const pendingMeetings = currentUser.role !== 'student' ? 
            await databaseService.getMeetingsForUser(currentUser.id) : [];

        alertList.innerHTML = '';

        if (pendingMeetings.length === 0 && notifications.length === 0) {
            alertList.innerHTML = '<div class="empty-state">No new alerts or notifications. You\'re all caught up! 🎉</div>';
            return;
        }
        
        // Display pending meeting requests (for staff/HOD only)
        if (currentUser.role !== 'student') {
            pendingMeetings.forEach(meeting => {
                const alertItem = document.createElement("div");
                alertItem.className = "alert-item meeting-request-alert priority-high";
                
                const meetingDate = meeting.createdAt ? meeting.createdAt.toLocaleString() : 'Recently';
                
                alertItem.innerHTML = `
                    <div class="notification-header">
                        <div class="notification-title">
                            <span class="notification-icon">📅</span>
                            Meeting Request
                        </div>
                        <div class="notification-time">${meetingDate}</div>
                    </div>
                    <div class="notification-content">
                        <p class="notification-message">You have a new meeting request from <strong>${meeting.fromUserName}</strong></p>
                        <div class="meeting-purpose">
                            <p><strong>Purpose:</strong> ${meeting.purpose}</p>
                        </div>
                        <div class="request-actions">
                            <button class="btn-approve" onclick="handleMeetingResponse('${meeting.id}', 'approved')">
                                <span>✅</span> Approve Meeting
                            </button>
                            <button class="btn-deny" onclick="handleMeetingResponse('${meeting.id}', 'denied')">
                                <span>❌</span> Deny Request
                            </button>
                        </div>
                    </div>
                `;
                alertList.appendChild(alertItem);
            });
        }

        // Display notifications for all users
        notifications.forEach((notification, index) => {
            const alertItem = document.createElement("div");
            alertItem.className = `alert-item notification ${notification.read ? 'read' : 'unread'} ${index < 3 ? 'new-notification' : ''}`;
            
            const notificationDate = notification.createdAt ? notification.createdAt.toLocaleString() : 'Recently';
            
            // Check if it's a meeting response and add appropriate styling
            const isMeetingResponse = notification.type === 'meeting_response';
            const isApproved = isMeetingResponse && notification.message.includes('approved');
            const isDenied = isMeetingResponse && notification.message.includes('denied');
            
            if (isApproved) {
                alertItem.style.borderLeftColor = '#27ae60';
            } else if (isDenied) {
                alertItem.style.borderLeftColor = '#e74c3c';
            }
            
            alertItem.innerHTML = `
                <div class="notification-header">
                    <div class="notification-title">
                        <span class="notification-icon">
                            ${isApproved ? '✅' : isDenied ? '❌' : '📩'}
                        </span>
                        ${isMeetingResponse ? 'Meeting Update' : 'Notification'}
                    </div>
                    <div class="notification-time">${notificationDate}</div>
                </div>
                <div class="notification-content">
                    <p class="notification-message">${notification.message}</p>
                    ${!notification.read ? `
                        <div class="notification-actions">
                            <button class="btn-mark-read" onclick="markNotificationAsRead('${notification.id}')">
                                <span>✓</span> Mark as Read
                            </button>
                        </div>
                    ` : ''}
                </div>
                ${!notification.read ? `<div class="notification-badge">New</div>` : ''}
            `;
            alertList.appendChild(alertItem);
        });

        console.log('✅ Enhanced alerts updated:', { 
            meetings: pendingMeetings.length, 
            notifications: notifications.length,
            userRole: currentUser.role 
        });

    } catch (error) {
        console.error('Error updating alerts:', error);
        alertList.innerHTML = '<div class="empty-state" style="color: #e74c3c;">Error loading alerts. Please check console.</div>';
    }
}

// ===== NOTIFICATION HANDLER =====
async function markNotificationAsRead(notificationId) {
    try {
        await databaseService.markNotificationAsRead(notificationId);
        updateAlerts();
    } catch (error) {
        console.error('Error marking notification as read:', error);
        meetingSystem.showToast('❌ Error marking notification as read', 'error');
    }
}

// ===== SETTINGS PAGE =====
function setupSettings() {
    const themeSwitch = document.getElementById("themeSwitch");
    const busySwitch = document.getElementById("busySwitch");
    const meetingSwitch = document.getElementById("meetingSwitch");

    // Dark mode toggle
    if (themeSwitch) {
        themeSwitch.addEventListener("change", () => {
            if (themeSwitch.checked) {
                document.body.classList.add("dark-mode");
                localStorage.setItem('theme', 'dark');
                console.log('Dark mode enabled');
            } else {
                document.body.classList.remove("dark-mode");
                localStorage.setItem('theme', 'light');
                console.log('Light mode enabled');
            }
        });
        
        // Apply saved theme preference on load
        if (localStorage.getItem('theme') === 'dark') {
            document.body.classList.add("dark-mode");
            themeSwitch.checked = true;
        }
    }

    // Busy toggle (for staff/HOD only)
    if (busySwitch && (currentUser.role === 'staff' || currentUser.role === 'hod')) {
        // Set initial state
        busySwitch.checked = currentUser.status === 'busy';
        
        busySwitch.addEventListener("change", async () => {
            const status = busySwitch.checked ? "busy" : "available";
            const statusColor = status === 'busy' ? '#e74c3c' : '#27ae60';
            
            try {
                await databaseService.updateUser(currentUser.id, { status: status });
                
                // Update profile display
                const statusElement = document.getElementById('currentStatus');
                if (statusElement) {
                    statusElement.textContent = status;
                    statusElement.style.color = statusColor;
                }
                
                meetingSystem.showToast(`Status updated to: ${status}`, 'success');
                console.log('✅ User status updated to:', status);
                
            } catch (error) {
                meetingSystem.showToast('❌ Error updating status: ' + error.message, 'error');
                // Revert switch on error
                busySwitch.checked = !busySwitch.checked;
            }
        });
    } else if (busySwitch) {
        // Hide busy switch for students
        busySwitch.parentElement.style.display = 'none';
    }

    // Meeting mode toggle
    if (meetingSwitch) {
        meetingSwitch.addEventListener("change", () => {
            const status = meetingSwitch.checked ? "ON" : "OFF";
            const message = meetingSwitch.checked ? 
                "Meeting mode ON: You'll receive notifications for all meeting requests." :
                "Meeting mode OFF: You'll only receive important notifications.";
            meetingSystem.showToast(`${message}`, 'info');
            console.log('Meeting mode:', status);
        });
    }
    
    console.log('✅ Settings setup complete');
}

function closeModal(modalElement) {
    if (modalElement) modalElement.style.display = "none";
}

// ===== MODAL SETUP =====
function setupModals() {
    const modal = document.getElementById("modal");
    const closeBtn = document.getElementById("closeBtn");
    const meetModal = document.getElementById("meetModal");
    const meetCloseBtn = document.getElementById("meetCloseBtn");

    if (closeBtn) closeBtn.onclick = () => closeModal(modal);
    if (meetCloseBtn) meetCloseBtn.onclick = () => meetingSystem.closeMeetModal();

    window.addEventListener("click", e => {
        if (e.target === modal) closeModal(modal);
        if (e.target === meetModal) meetingSystem.closeMeetModal();
    });
    
    console.log('✅ Modals setup complete');
}

// ===== AUTO LOGIN CHECK =====
function checkAutoLogin() {
    const savedUser = localStorage.getItem('currentUser');
    if (savedUser) {
        try {
            currentUser = JSON.parse(savedUser);
            console.log('🔑 Auto-login found for user:', currentUser.name);
            showAppPage();
            setupDashboard();
        } catch (error) {
            console.error('Error parsing saved user:', error);
            localStorage.removeItem('currentUser');
        }
    } else {
        console.log('🔑 No auto-login found, showing login page');
    }
}

function showAppPage() {
    const loginPage = document.getElementById("loginPage");
    const appPage = document.getElementById("appPage");
    
    if (loginPage) loginPage.style.display = "none";
    if (appPage) appPage.classList.remove("hidden");
}

// Make functions global
window.currentUser = currentUser;
window.updateAlerts = updateAlerts;
window.renderProfile = renderProfile;
window.openTimetable = openTimetable;
window.handleMeetingResponse = handleMeetingResponse;
window.markNotificationAsRead = markNotificationAsRead;
window.adminPanel = adminPanel;
window.meetingSystem = meetingSystem;
window.databaseService = databaseService;
window.timetableEditor = timetableEditor;
window.assignmentsSystem = assignmentsSystem;
window.showTimeSelectionModal = showTimeSelectionModal;
window.showReasonInputModal = showReasonInputModal;

// Add CSS for role badges and animations
const style = document.createElement('style');
style.textContent = `
    .role-badge {
        padding: 4px 8px;
        border-radius: 12px;
        font-size: 0.7rem;
        font-weight: 600;
        text-transform: uppercase;
    }
    .role-badge.student { background: #e3f2fd; color: #1976d2; }
    .role-badge.staff { background: #f3e5f5; color: #7b1fa2; }
    .role-badge.hod { background: #e8f5e8; color: #2e7d32; }
    
    @keyframes slideInRight {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    @keyframes slideOutRight {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
    
    .notification-toast {
        position: fixed;
        top: 20px;
        right: 20px;
        color: white;
        padding: 15px 20px;
        border-radius: 10px;
        box-shadow: 0 8px 25px rgba(0,0,0,0.3);
        z-index: 10000;
        max-width: 350px;
        animation: slideInRight 0.4s cubic-bezier(0.25, 0.46, 0.45, 0.94);
        border-left: 4px solid #2575fc;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    
    #editUserModal .modal-content,
    #addUserModal .modal-content {
        max-width: 500px;
    }
    
    #editUserModal input,
    #editUserModal select,
    #addUserModal input,
    #addUserModal select {
        width: 100%;
        padding: 12px;
        margin: 8px 0;
        border: 1px solid #ddd;
        border-radius: 8px;
        font-size: 1rem;
        transition: border-color 0.3s ease;
    }
    
    #editUserModal input:focus,
    #editUserModal select:focus,
    #addUserModal input:focus,
    #addUserModal select:focus {
        outline: none;
        border-color: var(--primary-color);
        box-shadow: 0 0 5px rgba(37, 117, 252, 0.3);
    }
    
    .dark-mode #editUserModal input,
    .dark-mode #editUserModal select,
    .dark-mode #addUserModal input,
    .dark-mode #addUserModal select {
        background: #2c2c2c;
        border-color: #444;
        color: var(--text-primary);
    }

    /* Enhanced Login Styles */
    .logo-container {
        text-align: center;
        margin-bottom: 30px;
    }
    
    .logo-container h1 {
        font-size: 2.5rem;
        font-weight: 700;
        background: linear-gradient(135deg, var(--secondary-color), var(--primary-color));
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        background-clip: text;
        margin-bottom: 5px;
    }
    
    .logo-container p {
        color: var(--text-secondary);
        font-size: 1rem;
        font-weight: 500;
    }
    
    .input-group {
        position: relative;
        margin: 20px 0;
    }
    
    .input-group i {
        position: absolute;
        left: 15px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--primary-color);
        font-size: 1.1rem;
    }
    
    .input-group input,
    .input-group select {
        width: 100%;
        padding: 14px 14px 14px 45px;
        border: 2px solid #e0e0e0;
        border-radius: 12px;
        font-size: 1rem;
        transition: all 0.3s ease;
        background: var(--background-card);
    }
    
    .input-group input:focus,
    .input-group select:focus {
        outline: none;
        border-color: var(--primary-color);
        box-shadow: 0 0 0 3px rgba(37, 117, 252, 0.1);
    }
    
    .dark-mode .input-group input,
    .dark-mode .input-group select {
        border-color: #444;
        background: #2c2c2c;
    }
    
    #loginBtn {
        width: 100%;
        padding: 15px;
        background: linear-gradient(135deg, var(--secondary-color), var(--primary-color));
        border: none;
        border-radius: 12px;
        color: white;
        font-size: 1.1rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.3s ease;
        margin-top: 10px;
    }
    
    #loginBtn:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 20px rgba(37, 117, 252, 0.4);
    }
    
    #loginBtn:disabled {
        opacity: 0.7;
        cursor: not-allowed;
        transform: none;
    }
    
    .error {
        display: none;
        color: #e74c3c;
        text-align: center;
        margin-top: 15px;
        padding: 10px;
        background: rgba(231, 76, 60, 0.1);
        border-radius: 8px;
        border: 1px solid rgba(231, 76, 60, 0.2);
    }
    
    /* Enhanced Meeting Response Modals */
    #meetingDate, #meetingTime, #denialReason {
        background: var(--background-card);
        color: var(--text-primary);
        border: 1px solid #ddd;
    }
    
    .dark-mode #meetingDate,
    .dark-mode #meetingTime,
    .dark-mode #denialReason {
        background: #2c2c2c;
        border-color: #444;
        color: var(--text-primary);
    }
    
    #meetingDate:focus,
    #meetingTime:focus,
    #denialReason:focus {
        outline: none;
        border-color: var(--primary-color);
        box-shadow: 0 0 5px rgba(37, 117, 252, 0.3);
    }
    
    /* Meeting response status colors */
    .notification-approved {
        border-left-color: #27ae60 !important;
    }
    
    .notification-denied {
        border-left-color: #e74c3c !important;
    }
    
    .notification-approved .notification-header {
        background: linear-gradient(135deg, #27ae60, #2ecc71) !important;
    }
    
    .notification-denied .notification-header {
        background: linear-gradient(135deg, #e74c3c, #c0392b) !important;
    }
`;
document.head.appendChild(style);