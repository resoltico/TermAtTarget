on consentButton(expectedApp, decision)
    set candidateNames to {"UserNotificationCenter", "CoreServicesUIAgent", expectedApp}
    tell application "System Events"
        repeat with processName in candidateNames
            set targetName to contents of processName
            with timeout of 2 seconds
                try
                    repeat with p in (get application processes whose name is targetName)
                        repeat with w in (get windows of p)
                            set texts to (value of every static text of w) as text
                            if texts contains expectedApp and texts contains "network volume" then
                                repeat with b in (get buttons of w)
                                    set labelText to name of b as text
                                    if labelText is decision or (decision is "Don't Allow" and labelText is "Don’t Allow") then return contents of b
                                end repeat
                            end if
                        end repeat
                    end repeat
                on error messageText number errorNumber
                    -- A process can exit or stop answering as a dialog closes.
                    if errorNumber is not in {-1712, -1719, -1728} then error messageText number errorNumber
                end try
            end timeout
        end repeat
    end tell
    return missing value
end consentButton

on run argv
    set decision to item 2 of argv
    set matchedButton to consentButton(item 1 of argv, decision)
    if matchedButton is missing value then return
    -- A timed-out click is ambiguous. Leave that error visible to the caller.
    with timeout of 2 seconds
        tell application "System Events" to click matchedButton
    end timeout
    return decision
end run
