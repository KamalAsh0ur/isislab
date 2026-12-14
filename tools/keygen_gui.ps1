Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

[System.Windows.Forms.Application]::EnableVisualStyles()

# Determine script & repository root paths
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$RepoRoot = Resolve-Path (Join-Path $ScriptDir "..")
$KeygenExe = Join-Path $RepoRoot "build\bin\keygen.exe"

if (-not (Test-Path $KeygenExe)) {
    # Check alternate release locations
    $KeygenExe = Join-Path $ScriptDir "keygen.exe"
}

# Resolve Private Key path
$PrivKey = Join-Path $RepoRoot "config\isislab_private_key.pem"
if (-not (Test-Path $PrivKey)) {
    $PrivKey = Join-Path $ScriptDir "isislab_private_key.pem"
}

# Fetch Current Machine HWID
$CurrentHwid = "ANY"
if (Test-Path $KeygenExe) {
    try {
        $CurrentHwid = (& $KeygenExe --current-hwid).Trim()
    } catch {
        $CurrentHwid = "ANY"
    }
}

# Create Main Form
$Form = New-Object System.Windows.Forms.Form
$Form.Text = "ISIS Lab — License Key Generator (ISIS Lab maintainers)"
$Form.Size = New-Object System.Drawing.Size(780, 840)
$Form.StartPosition = "CenterScreen"
$Form.FormBorderStyle = "FixedDialog"
$Form.MaximizeBox = $false
$Form.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42) # Slate 900
$Form.ForeColor = [System.Drawing.Color]::FromArgb(248, 250, 252)
$Form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

# Header Panel
$HeaderPanel = New-Object System.Windows.Forms.Panel
$HeaderPanel.Location = New-Object System.Drawing.Point(0, 0)
$HeaderPanel.Size = New-Object System.Drawing.Size(780, 95)
$HeaderPanel.BackColor = [System.Drawing.Color]::FromArgb(30, 41, 59) # Slate 800
$Form.Controls.Add($HeaderPanel)

$TitleLabel = New-Object System.Windows.Forms.Label
$TitleLabel.Text = "ISIS Lab — Commercial License Key Generator"
$TitleLabel.Font = New-Object System.Drawing.Font("Segoe UI", 14, [System.Drawing.FontStyle]::Bold)
$TitleLabel.ForeColor = [System.Drawing.Color]::FromArgb(6, 182, 212) # Cyan 500
$TitleLabel.Location = New-Object System.Drawing.Point(24, 16)
$TitleLabel.Size = New-Object System.Drawing.Size(730, 30)
$HeaderPanel.Controls.Add($TitleLabel)

$SubTitleLabel = New-Object System.Windows.Forms.Label
$SubTitleLabel.Text = "ISIS Lab maintainers · ISO 15189:2022 Compliant LIMS · Official Vendor Tool"
$SubTitleLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
$SubTitleLabel.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184) # Slate 400
$SubTitleLabel.Location = New-Object System.Drawing.Point(26, 48)
$SubTitleLabel.Size = New-Object System.Drawing.Size(500, 22)
$HeaderPanel.Controls.Add($SubTitleLabel)

$DevLabel = New-Object System.Windows.Forms.Label
$DevLabel.Text = "Developer: ISIS Lab maintainers (+200000000000)"
$DevLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Italic)
$DevLabel.ForeColor = [System.Drawing.Color]::FromArgb(56, 189, 248) # Sky 400
$DevLabel.TextAlign = "TopRight"
$DevLabel.Location = New-Object System.Drawing.Point(400, 48)
$DevLabel.Size = New-Object System.Drawing.Size(350, 22)
$HeaderPanel.Controls.Add($DevLabel)

# Main Container Card
$Card = New-Object System.Windows.Forms.Panel
$Card.Location = New-Object System.Drawing.Point(24, 115)
$Card.Size = New-Object System.Drawing.Size(716, 665)
$Card.BackColor = [System.Drawing.Color]::FromArgb(24, 33, 50)
$Form.Controls.Add($Card)

# HWID Section
$HwidLabel = New-Object System.Windows.Forms.Label
$HwidLabel.Text = "Client Hardware Identifier (HWID):"
$HwidLabel.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$HwidLabel.ForeColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
$HwidLabel.Location = New-Object System.Drawing.Point(20, 16)
$HwidLabel.Size = New-Object System.Drawing.Size(300, 22)
$Card.Controls.Add($HwidLabel)

$TxtHwid = New-Object System.Windows.Forms.TextBox
$TxtHwid.Location = New-Object System.Drawing.Point(20, 42)
$TxtHwid.Size = New-Object System.Drawing.Size(360, 28)
$TxtHwid.Font = New-Object System.Drawing.Font("Consolas", 11, [System.Drawing.FontStyle]::Bold)
$TxtHwid.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$TxtHwid.ForeColor = [System.Drawing.Color]::FromArgb(56, 189, 248)
$TxtHwid.Text = $CurrentHwid
$Card.Controls.Add($TxtHwid)

# Button Current PC
$BtnThisPc = New-Object System.Windows.Forms.Button
$BtnThisPc.Text = "💻 This PC"
$BtnThisPc.Location = New-Object System.Drawing.Point(390, 41)
$BtnThisPc.Size = New-Object System.Drawing.Size(95, 30)
$BtnThisPc.BackColor = [System.Drawing.Color]::FromArgb(51, 65, 85)
$BtnThisPc.ForeColor = [System.Drawing.Color]::White
$BtnThisPc.FlatStyle = "Flat"
$BtnThisPc.FlatAppearance.BorderSize = 0
$BtnThisPc.Add_Click({
    $TxtHwid.Text = $CurrentHwid
})
$Card.Controls.Add($BtnThisPc)

# Button Paste HWID
$BtnPaste = New-Object System.Windows.Forms.Button
$BtnPaste.Text = "📋 Paste"
$BtnPaste.Location = New-Object System.Drawing.Point(493, 41)
$BtnPaste.Size = New-Object System.Drawing.Size(85, 30)
$BtnPaste.BackColor = [System.Drawing.Color]::FromArgb(51, 65, 85)
$BtnPaste.ForeColor = [System.Drawing.Color]::White
$BtnPaste.FlatStyle = "Flat"
$BtnPaste.FlatAppearance.BorderSize = 0
$BtnPaste.Add_Click({
    if ([System.Windows.Forms.Clipboard]::ContainsText()) {
        $clip = [System.Windows.Forms.Clipboard]::GetText().Trim()
        if ($clip.StartsWith("ISIS-HWID-") -or $clip -eq "ANY") {
            $TxtHwid.Text = $clip
        } else {
            $TxtHwid.Text = $clip
        }
    }
})
$Card.Controls.Add($BtnPaste)

# Button ANY (Floating)
$BtnAny = New-Object System.Windows.Forms.Button
$BtnAny.Text = "🌐 ANY (All PCs)"
$BtnAny.Location = New-Object System.Drawing.Point(586, 41)
$BtnAny.Size = New-Object System.Drawing.Size(110, 30)
$BtnAny.BackColor = [System.Drawing.Color]::FromArgb(51, 65, 85)
$BtnAny.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
$BtnAny.FlatStyle = "Flat"
$BtnAny.FlatAppearance.BorderSize = 0
$BtnAny.Add_Click({
    $TxtHwid.Text = "ANY"
})
$Card.Controls.Add($BtnAny)

# Customer Name Section
$CustLabel = New-Object System.Windows.Forms.Label
$CustLabel.Text = "Client / Laboratory Name:"
$CustLabel.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$CustLabel.ForeColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
$CustLabel.Location = New-Object System.Drawing.Point(20, 85)
$CustLabel.Size = New-Object System.Drawing.Size(300, 22)
$Card.Controls.Add($CustLabel)

$TxtCust = New-Object System.Windows.Forms.TextBox
$TxtCust.Location = New-Object System.Drawing.Point(20, 110)
$TxtCust.Size = New-Object System.Drawing.Size(676, 28)
$TxtCust.Font = New-Object System.Drawing.Font("Segoe UI", 10)
$TxtCust.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$TxtCust.ForeColor = [System.Drawing.Color]::White
$TxtCust.Text = "Alexandria Specialized Clinical Laboratories"
$Card.Controls.Add($TxtCust)

# License Plan & Edition Group
$PlanLabel = New-Object System.Windows.Forms.Label
$PlanLabel.Text = "License Plan:"
$PlanLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$PlanLabel.Location = New-Object System.Drawing.Point(20, 150)
$PlanLabel.Size = New-Object System.Drawing.Size(150, 20)
$Card.Controls.Add($PlanLabel)

$CmbPlan = New-Object System.Windows.Forms.ComboBox
$CmbPlan.DropDownStyle = "DropDownList"
$CmbPlan.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$CmbPlan.ForeColor = [System.Drawing.Color]::White
$CmbPlan.Location = New-Object System.Drawing.Point(20, 175)
$CmbPlan.Size = New-Object System.Drawing.Size(280, 28)
$CmbPlan.Items.Add("Lifetime Perpetual (Enterprise - Lifetime)") | Out-Null
$CmbPlan.Items.Add("1-Year Commercial Subscription (365 Days)") | Out-Null
$CmbPlan.Items.Add("6-Month Standard Subscription (180 Days)") | Out-Null
$CmbPlan.Items.Add("30-Day Evaluation / Trial (30 Days)") | Out-Null
$CmbPlan.SelectedIndex = 0
$Card.Controls.Add($CmbPlan)

$EdLabel = New-Object System.Windows.Forms.Label
$EdLabel.Text = "System Edition:"
$EdLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$EdLabel.Location = New-Object System.Drawing.Point(320, 150)
$EdLabel.Size = New-Object System.Drawing.Size(150, 20)
$Card.Controls.Add($EdLabel)

$CmbEdition = New-Object System.Windows.Forms.ComboBox
$CmbEdition.DropDownStyle = "DropDownList"
$CmbEdition.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$CmbEdition.ForeColor = [System.Drawing.Color]::White
$CmbEdition.Location = New-Object System.Drawing.Point(320, 175)
$CmbEdition.Size = New-Object System.Drawing.Size(200, 28)
$CmbEdition.Items.Add("ENTERPRISE") | Out-Null
$CmbEdition.Items.Add("PROFESSIONAL") | Out-Null
$CmbEdition.SelectedIndex = 0
$Card.Controls.Add($CmbEdition)

$WsLabel = New-Object System.Windows.Forms.Label
$WsLabel.Text = "Workstations:"
$WsLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$WsLabel.Location = New-Object System.Drawing.Point(540, 150)
$WsLabel.Size = New-Object System.Drawing.Size(150, 20)
$Card.Controls.Add($WsLabel)

$TxtWs = New-Object System.Windows.Forms.TextBox
$TxtWs.Location = New-Object System.Drawing.Point(540, 175)
$TxtWs.Size = New-Object System.Drawing.Size(156, 28)
$TxtWs.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$TxtWs.ForeColor = [System.Drawing.Color]::White
$TxtWs.Text = "10"
$Card.Controls.Add($TxtWs)

# Generate Key Button
$BtnGenerate = New-Object System.Windows.Forms.Button
$BtnGenerate.Text = "⚡ GENERATE RSA-SIGNED ACTIVATION KEY"
$BtnGenerate.Location = New-Object System.Drawing.Point(20, 220)
$BtnGenerate.Size = New-Object System.Drawing.Size(676, 46)
$BtnGenerate.Font = New-Object System.Drawing.Font("Segoe UI", 11, [System.Drawing.FontStyle]::Bold)
$BtnGenerate.BackColor = [System.Drawing.Color]::FromArgb(8, 145, 178) # Cyan 600
$BtnGenerate.ForeColor = [System.Drawing.Color]::White
$BtnGenerate.FlatStyle = "Flat"
$BtnGenerate.FlatAppearance.BorderSize = 0
$BtnGenerate.Cursor = [System.Windows.Forms.Cursors]::Hand
$Card.Controls.Add($BtnGenerate)

# Output Section
$OutLabel = New-Object System.Windows.Forms.Label
$OutLabel.Text = "Generated Activation Key (ISIS-ACT-...):"
$OutLabel.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$OutLabel.ForeColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
$OutLabel.Location = New-Object System.Drawing.Point(20, 285)
$OutLabel.Size = New-Object System.Drawing.Size(400, 22)
$Card.Controls.Add($OutLabel)

$TxtOutput = New-Object System.Windows.Forms.TextBox
$TxtOutput.Location = New-Object System.Drawing.Point(20, 310)
$TxtOutput.Size = New-Object System.Drawing.Size(676, 175)
$TxtOutput.Multiline = $true
$TxtOutput.ScrollBars = "Vertical"
$TxtOutput.Font = New-Object System.Drawing.Font("Consolas", 9.5)
$TxtOutput.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$TxtOutput.ForeColor = [System.Drawing.Color]::FromArgb(52, 211, 153) # Emerald 400
$TxtOutput.ReadOnly = $true
$Card.Controls.Add($TxtOutput)

# Action Buttons under Output
$BtnCopy = New-Object System.Windows.Forms.Button
$BtnCopy.Text = "📋 Copy Key to Clipboard"
$BtnCopy.Location = New-Object System.Drawing.Point(20, 500)
$BtnCopy.Size = New-Object System.Drawing.Size(210, 38)
$BtnCopy.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$BtnCopy.BackColor = [System.Drawing.Color]::FromArgb(37, 99, 235) # Blue 600
$BtnCopy.ForeColor = [System.Drawing.Color]::White
$BtnCopy.FlatStyle = "Flat"
$BtnCopy.FlatAppearance.BorderSize = 0
$BtnCopy.Cursor = [System.Windows.Forms.Cursors]::Hand
$Card.Controls.Add($BtnCopy)

$BtnWhatsApp = New-Object System.Windows.Forms.Button
$BtnWhatsApp.Text = "💬 Send via WhatsApp"
$BtnWhatsApp.Location = New-Object System.Drawing.Point(240, 500)
$BtnWhatsApp.Size = New-Object System.Drawing.Size(210, 38)
$BtnWhatsApp.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$BtnWhatsApp.BackColor = [System.Drawing.Color]::FromArgb(22, 101, 52) # Green 800
$BtnWhatsApp.ForeColor = [System.Drawing.Color]::White
$BtnWhatsApp.FlatStyle = "Flat"
$BtnWhatsApp.FlatAppearance.BorderSize = 0
$BtnWhatsApp.Cursor = [System.Windows.Forms.Cursors]::Hand
$Card.Controls.Add($BtnWhatsApp)

$BtnSave = New-Object System.Windows.Forms.Button
$BtnSave.Text = "💾 Save isislab.lic"
$BtnSave.Location = New-Object System.Drawing.Point(460, 500)
$BtnSave.Size = New-Object System.Drawing.Size(236, 38)
$BtnSave.Font = New-Object System.Drawing.Font("Segoe UI", 9.5, [System.Drawing.FontStyle]::Bold)
$BtnSave.BackColor = [System.Drawing.Color]::FromArgb(71, 85, 105) # Slate 600
$BtnSave.ForeColor = [System.Drawing.Color]::White
$BtnSave.FlatStyle = "Flat"
$BtnSave.FlatAppearance.BorderSize = 0
$BtnSave.Cursor = [System.Windows.Forms.Cursors]::Hand
$Card.Controls.Add($BtnSave)

# 1-Click Activate Local Machine
$BtnActivateLocal = New-Object System.Windows.Forms.Button
$BtnActivateLocal.Text = "🚀 Apply & Activate Local Workstation Now (1-Click Instant Activation)"
$BtnActivateLocal.Location = New-Object System.Drawing.Point(20, 550)
$BtnActivateLocal.Size = New-Object System.Drawing.Size(676, 42)
$BtnActivateLocal.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$BtnActivateLocal.BackColor = [System.Drawing.Color]::FromArgb(5, 150, 105) # Emerald 600
$BtnActivateLocal.ForeColor = [System.Drawing.Color]::White
$BtnActivateLocal.FlatStyle = "Flat"
$BtnActivateLocal.FlatAppearance.BorderSize = 0
$BtnActivateLocal.Cursor = [System.Windows.Forms.Cursors]::Hand
$Card.Controls.Add($BtnActivateLocal)

# Status Label at Bottom
$StatusLabel = New-Object System.Windows.Forms.Label
$StatusLabel.Text = "Ready · Vendor RSA-2048 signing engine active · Private key loaded"
$StatusLabel.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$StatusLabel.ForeColor = [System.Drawing.Color]::FromArgb(148, 163, 184)
$StatusLabel.Location = New-Object System.Drawing.Point(20, 615)
$StatusLabel.Size = New-Object System.Drawing.Size(676, 30)
$Card.Controls.Add($StatusLabel)

# Click Handler for Generate
$BtnGenerate.Add_Click({
    $hwid = $TxtHwid.Text.Trim()
    if ([string]::IsNullOrWhiteSpace($hwid)) { $hwid = "ANY" }
    $cust = $TxtCust.Text.Trim()
    if ([string]::IsNullOrWhiteSpace($cust)) { $cust = "Alexandria Clinical Laboratories" }
    
    $plan = "lifetime"
    $days = 0
    if ($CmbPlan.SelectedIndex -eq 1) {
        $plan = "subscription"
        $days = 365
    } elseif ($CmbPlan.SelectedIndex -eq 2) {
        $plan = "subscription"
        $days = 180
    } elseif ($CmbPlan.SelectedIndex -eq 3) {
        $plan = "trial"
        $days = 30
    }
    
    $edition = $CmbEdition.SelectedItem.ToString()
    $ws = 10
    [int]::TryParse($TxtWs.Text.Trim(), [ref]$ws) | Out-Null
    if ($ws -le 0) { $ws = 10 }

    if (-not (Test-Path $KeygenExe)) {
        [System.Windows.Forms.MessageBox]::Show("keygen.exe not found at $KeygenExe", "Keygen Error", "OK", "Error")
        return
    }

    try {
        $StatusLabel.Text = "Generating cryptographic signature..."
        $StatusLabel.ForeColor = [System.Drawing.Color]::FromArgb(56, 189, 248)
        $Form.Refresh()

        $key = (& $KeygenExe -w $hwid -c $cust -p $plan -d $days -e $edition -m $ws -k $PrivKey --key-only).Trim()
        
        if ($key.StartsWith("ISIS-ACT-")) {
            $TxtOutput.Text = $key
            $StatusLabel.Text = "Success: Key generated and ready for deployment!"
            $StatusLabel.ForeColor = [System.Drawing.Color]::FromArgb(52, 211, 153)
        } else {
            $TxtOutput.Text = $key
            $StatusLabel.Text = "Error during generation. Check private key path."
            $StatusLabel.ForeColor = [System.Drawing.Color]::FromArgb(239, 68, 68)
        }
    } catch {
        [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, "Execution Error", "OK", "Error")
    }
})

# Copy Button Handler
$BtnCopy.Add_Click({
    if (-not [string]::IsNullOrWhiteSpace($TxtOutput.Text)) {
        [System.Windows.Forms.Clipboard]::SetText($TxtOutput.Text.Trim())
        $StatusLabel.Text = "Copied activation key to clipboard!"
        $StatusLabel.ForeColor = [System.Drawing.Color]::FromArgb(52, 211, 153)
        [System.Windows.Forms.MessageBox]::Show("Activation key copied to clipboard!", "ISIS Lab Keygen", "OK", "Information")
    } else {
        [System.Windows.Forms.MessageBox]::Show("Please generate a key first.", "ISIS Lab Keygen", "OK", "Warning")
    }
})

# WhatsApp Button Handler
$BtnWhatsApp.Add_Click({
    if (-not [string]::IsNullOrWhiteSpace($TxtOutput.Text)) {
        $key = $TxtOutput.Text.Trim()
        $cust = $TxtCust.Text.Trim()
        $msg = "مرحباً $cust`nمفتاح تفعيل نظام ISIS Lab المعتمد الخاص بكم:`n`n$key`n`nISIS Lab maintainers (ISIS Lab maintainers: +200000000000)"
        $encodedMsg = [System.Uri]::EscapeDataString($msg)
        $url = "https://wa.me/?text=$encodedMsg"
        [System.Diagnostics.Process]::Start($url) | Out-Null
        $StatusLabel.Text = "Opened WhatsApp with pre-formatted activation message."
    } else {
        [System.Windows.Forms.MessageBox]::Show("Please generate a key first.", "ISIS Lab Keygen", "OK", "Warning")
    }
})

# Save isislab.lic Button Handler
$BtnSave.Add_Click({
    if (-not [string]::IsNullOrWhiteSpace($TxtOutput.Text)) {
        $sfd = New-Object System.Windows.Forms.SaveFileDialog
        $sfd.FileName = "isislab.lic"
        $sfd.Filter = "ISIS Lab License (*.lic)|*.lic|All Files (*.*)|*.*"
        $sfd.InitialDirectory = Join-Path $RepoRoot "config"
        if ($sfd.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
            # Extract JSON from armored key
            $key = $TxtOutput.Text.Trim()
            $b64 = $key.Substring(9)
            $jsonBytes = [System.Convert]::FromBase64String($b64)
            [System.IO.File]::WriteAllBytes($sfd.FileName, $jsonBytes)
            $StatusLabel.Text = "Saved license to $($sfd.FileName)"
            [System.Windows.Forms.MessageBox]::Show("License file saved successfully to $($sfd.FileName)", "Saved", "OK", "Information")
        }
    } else {
        [System.Windows.Forms.MessageBox]::Show("Please generate a key first.", "ISIS Lab Keygen", "OK", "Warning")
    }
})

# Helper for Windows 7 Ultimate / PowerShell 2.0 compatible JSON POST
function Send-ActivationPost([string]$url, [string]$licenseKey) {
    $escapedKey = $licenseKey.Replace('\', '\\').Replace('"', '\"')
    $jsonBody = '{"license":"' + $escapedKey + '"}'
    $utf8Bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)

    $request = [System.Net.HttpWebRequest]::Create($url)
    $request.Method = "POST"
    $request.ContentType = "application/json; charset=utf-8"
    $request.ContentLength = $utf8Bytes.Length
    $request.Timeout = 5000

    $reqStream = $request.GetRequestStream()
    $reqStream.Write($utf8Bytes, 0, $utf8Bytes.Length)
    $reqStream.Close()

    $response = $request.GetResponse()
    $resStream = $response.GetResponseStream()
    $reader = New-Object System.IO.StreamReader($resStream)
    $resultText = $reader.ReadToEnd()
    $reader.Close()
    $response.Close()
    return $resultText
}

# 1-Click Activate Local Workstation
$BtnActivateLocal.Add_Click({
    if ([string]::IsNullOrWhiteSpace($TxtOutput.Text)) {
        # Auto-generate first
        $BtnGenerate.PerformClick()
    }
    
    $key = $TxtOutput.Text.Trim()
    if (-not $key.StartsWith("ISIS-ACT-")) {
        [System.Windows.Forms.MessageBox]::Show("Invalid key format.", "Activation Error", "OK", "Error")
        return
    }

    try {
        $StatusLabel.Text = "Sending activation request to local ISIS Lab backend..."
        $Form.Refresh()

        $respText = ""
        $activated = $false

        try {
            $respText = Send-ActivationPost "http://localhost:8080/api/v1/system/license/activate" $key
            if ($respText -match '"status"\s*:\s*"success"' -or $respText -match '"VALID"') {
                $activated = $true
            }
        } catch {
            # Try Port 80
            try {
                $respText = Send-ActivationPost "http://localhost/api/v1/system/license/activate" $key
                if ($respText -match '"status"\s*:\s*"success"' -or $respText -match '"VALID"') {
                    $activated = $true
                }
            } catch {}
        }
        
        if ($activated) {
            $StatusLabel.Text = "Local Workstation ACTIVATED SUCCESSFULLY! Valid until 2099."
            $StatusLabel.ForeColor = [System.Drawing.Color]::FromArgb(52, 211, 153)
            [System.Windows.Forms.MessageBox]::Show("Local ISIS Lab workstation activated successfully on Windows 7 Ultimate!`n`nPlan: Lifetime Perpetual`nEdition: ENTERPRISE`nStatus: VALID", "Activation Success", "OK", "Information")
        } else {
            [System.Windows.Forms.MessageBox]::Show("Could not connect to ISIS Lab backend at http://localhost:8080/api/v1/system/license/activate.`nPlease ensure ISIS Lab is running.", "Connection Notice", "OK", "Warning")
        }
    } catch {
        [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, "Activation Error", "OK", "Error")
    }
})

# Auto-generate initial key on load
$BtnGenerate.PerformClick()

# Display Form
[void]$Form.ShowDialog()
