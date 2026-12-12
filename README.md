# 💻 LaptopGuard – Smart Cross-Platform Laptop Tracking and Recovery

**Developed by: MARAMREDDY SHIVA NANDHESWARA REDDY**

LaptopGuard is a smart laptop tracking and recovery platform designed to help users locate and manage their laptops when they are lost or misplaced. It combines online location tracking, Bluetooth Low Energy (BLE) discovery, location history, remote sound alerts and experimental offline discovery.

The project also investigates whether compatible laptops can remain discoverable during Sleep Mode, Hibernate and shutdown through supported hardware and firmware capabilities.

---

## 🚀 Project Overview

LaptopGuard aims to provide multiple ways to discover a registered laptop:

- **Online Tracking:** Reports the laptop's available location when it is powered on, connected to the internet and running the authorized tracking agent.
- **Offline Discovery:** Investigates Bluetooth Low Energy (BLE) technology to detect compatible laptops even when Wi-Fi is disconnected.
- **Sleep Mode Discovery:** Researches whether supported laptop hardware can continue BLE advertising during Sleep Mode.
- **Nearby Device Detection:** Uses participating detector devices to identify valid Bluetooth signals and report nearby observations.
- **Location History:** Stores previous location reports with timestamps.
- **Remote Sound Alert:** Allows the owner to request a sound alert on an online laptop running the authorized agent.
- **Lost and Recovered Status:** Allows owners to mark their laptops as missing or recovered.

## ✨ Key Features

### 1. Live Laptop Location Tracking
- Authorized location reporting.
- Location displayed on an interactive map.
- Location timestamp and accuracy information.
- Last-known location tracking.

### 2. Bluetooth Offline Discovery
- Uses Bluetooth Low Energy (BLE).
- Investigates laptop discovery without Wi-Fi.
- Supports nearby participating detector devices.
- Uses rotating Bluetooth identifiers for privacy.

### 3. Sleep Mode Discovery Research
- Investigates Bluetooth discovery during Sleep Mode.
- Tests compatible laptop models and firmware.
- Records successful and unsuccessful detection results.
- Evaluates detection reliability and battery impact.

### 4. Remote Sound Alert
- Sends a sound-alert request from the dashboard.
- Plays an alert through the laptop speakers.
- Allows the owner to stop the alert.
- Displays command delivery and acknowledgement status.

### 5. Location History and Notifications
- Displays previous location reports.
- Provides missing and recovered device status.
- Generates notifications after valid new reports.

### 6. Secure Device Management
- User registration and login.
- Laptop registration and management.
- Owner-based access control.
- Protected device and location information.

## 🛠️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite, HTML, CSS, JavaScript |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Authentication | Supabase Auth |
| Laptop Agent | Python |
| Bluetooth | Bluetooth Low Energy (BLE) |
| Detector Application | Android Kotlin |
| Maps | Google Maps / OpenStreetMap |
| API | REST API |

## 🏗️ System Architecture

The project follows a client-server architecture.

1. The owner creates an account and registers a laptop.
2. The authorized laptop agent reports its available location.
3. The backend validates the report and stores it in the database.
4. The dashboard displays the latest valid location.
5. BLE-compatible hardware can be investigated for offline discovery.
6. Nearby participating devices detect valid BLE signals.
7. The backend validates detection reports.
8. The owner can view nearby detections and location history.
9. The owner can request a remote sound alert when the laptop is online and the agent is running.

## 📡 Laptop Tracking Capabilities

| Laptop Condition | Expected Capability |
|---|---|
| Powered ON + Internet | Online location tracking and sound alert |
| Powered ON + Wi-Fi OFF | Experimental BLE discovery |
| Sleep Mode | BLE discovery research on compatible hardware |
| Hibernate | Not guaranteed; requires separate testing |
| Fully Shut Down | Not guaranteed; requires manufacturer-supported hardware |
| Battery Empty | Normally unavailable |

**Important:** Sleep Mode, Hibernate and shutdown discovery are hardware-dependent research objectives, not guaranteed features. Ordinary software cannot guarantee live tracking when a laptop is fully powered off. LaptopGuard displays only verified detections and never generates fake live coordinates.

## 🗄️ Database Design

The proposed database includes:

- `profiles` – Owner information.
- `devices` – Registered laptop details.
- `device_agents` – Authorized agent installations.
- `location_reports` – Online location history.
- `ble_identifiers` – Rotating Bluetooth identifiers.
- `ble_detections` – Nearby device observations.
- `alerts` – Owner notifications.
- `sound_commands` – Remote sound-alert commands.
- `hardware_test_results` – Bluetooth hardware testing results.

## 🔌 API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/devices` | Register a laptop |
| GET | `/api/devices` | List registered laptops |
| GET | `/api/devices/:id` | View laptop details |
| PATCH | `/api/devices/:id` | Update laptop details |
| DELETE | `/api/devices/:id` | Remove a laptop |
| POST | `/api/agent/location` | Submit laptop location |
| GET | `/api/devices/:id/locations/latest` | Get latest location |
| GET | `/api/devices/:id/locations` | View location history |
| POST | `/api/devices/:id/mark-lost` | Mark laptop as missing |
| POST | `/api/detections` | Submit BLE detection |
| GET | `/api/alerts` | View notifications |
| POST | `/api/devices/:id/sound-alert` | Request sound alert |
| POST | `/api/devices/:id/sound-alert/stop` | Stop sound alert |

*These are the proposed API routes in the project specification. Actual availability depends on implementation.*

## 🔐 Security and Privacy

- Secure authentication and authorization.
- HTTPS communication.
- Owner consent before location collection.
- Protected device and location records.
- Rotating BLE identifiers.
- Detector participation requires opt-in.
- Location history is accessible only to the authorized owner.
- No unauthorized or covert tracking.

## 🧪 Testing and Evaluation

The project evaluates:

- Laptop registration and authentication.
- Online location reporting.
- Internet disconnection.
- Bluetooth discovery without Wi-Fi.
- Sleep Mode BLE feasibility.
- Hibernate and shutdown compatibility.
- Remote sound-alert functionality.
- Location accuracy and detection reliability.
- Security and unauthorized access prevention.

## 🎯 Expected Outcome

The expected outcome is a smart laptop tracking and recovery prototype that provides online location reporting, location history, device management, lost/recovered status and remote sound alerts.

An additional research component evaluates offline Bluetooth discovery and Sleep Mode compatibility on selected laptop models.

## 🔮 Future Enhancements

- Cross-platform laptop agent.
- Dedicated Android detector application.
- Improved BLE discovery network.
- Hardware compatibility database.
- Push notifications.
- Advanced location history and analytics.
- Expanded laptop recovery support.

## 👨‍💻 Developer

**MARAMREDDY SHIVA NANDHESWARA REDDY**

GitHub: [mnandu0011-design](https://github.com/mnandu0011-design)

LinkedIn: [My LinkedIn Profile](https://www.linkedin.com/in/maramreddy-shiva-nandheswara-reddy-205a773a8/)

---

**Project Name:** LaptopGuard  
**Category:** Software Development | Cybersecurity | IoT | Bluetooth Technology  
**Project Type:** Smart Laptop Tracking and Recovery System

*LaptopGuard – Helping users track, discover and recover their laptops through intelligent tracking technologies.*
