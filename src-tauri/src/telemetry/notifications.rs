use crate::telemetry::{NotificationItem, NotificationsPayload};
use std::os::windows::process::CommandExt;
use windows::UI::Notifications::Management::{
    UserNotificationListener, UserNotificationListenerAccessStatus,
};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn get_notifications_payload() -> NotificationsPayload {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let Ok(listener) = UserNotificationListener::Current() else {
        return NotificationsPayload {
            access_granted: false,
            items: Vec::new(),
        };
    };

    let access = listener
        .RequestAccessAsync()
        .and_then(|op| op.get())
        .unwrap_or(UserNotificationListenerAccessStatus::Unspecified);

    if access != UserNotificationListenerAccessStatus::Allowed {
        return NotificationsPayload {
            access_granted: false,
            items: Vec::new(),
        };
    }

    let mut items = Vec::new();
    if let Ok(op) = listener.GetNotificationsAsync(NotificationKinds::Toast) {
        if let Ok(list) = op.get() {
            for notif in list {
                let id = notif.Id().unwrap_or(0);
                let app_name = notif
                    .AppInfo()
                    .and_then(|info| info.DisplayInfo())
                    .and_then(|d| d.DisplayName())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|_| "System".to_string());

                let mut title = String::new();
                let mut body = String::new();
                if let Ok(toast_binding_name) = KnownNotificationBindings::ToastGeneric() {
                    if let Ok(visual) = notif.Notification().and_then(|n| n.Visual()) {
                        if let Ok(binding) = visual.GetBinding(&toast_binding_name) {
                            if let Ok(texts) = binding.GetTextElements() {
                                for (idx, el) in texts.into_iter().enumerate() {
                                    let txt = el.Text().map(|s| s.to_string()).unwrap_or_default();
                                    if idx == 0 {
                                        title = txt;
                                    } else if !txt.is_empty() {
                                        if !body.is_empty() {
                                            body.push(' ');
                                        }
                                        body.push_str(&txt);
                                    }
                                }
                            }
                        }
                    }
                }

                if !title.is_empty() || !body.is_empty() {
                    items.push(NotificationItem {
                        id,
                        app_name,
                        title: if title.is_empty() {
                            "Notification".to_string()
                        } else {
                            title
                        },
                        body,
                    });
                }
            }
        }
    }

    items.reverse();
    NotificationsPayload {
        access_granted: true,
        items,
    }
}

pub fn remove_notification(id: u32) -> Result<(), String> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
    let listener = UserNotificationListener::Current().map_err(|e| e.to_string())?;
    listener.RemoveNotification(id).map_err(|e| e.to_string())
}

pub fn open_windows_action_center() -> Result<(), String> {
    std::process::Command::new("cmd")
        .args(["/C", "start", "", "ms-actioncenter:"])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}
