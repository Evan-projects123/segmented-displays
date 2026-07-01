const canvas = document.getElementById('displayCanvas');
const ctx = canvas.getContext('2d');

let mode = 'design';
let segments = []; // { x1, y1, x2, y2, active: true/false }
let isDrawing = false;
let startX, startY;

// Track editing state
let draggedPoint = null; // Will hold: { segment, pointKey ('p1' or 'p2') }

function setMode(newMode) {
    mode = newMode;
    document.getElementById('btn-design').classList.toggle('active', mode === 'design');
    document.getElementById('btn-simulate').classList.toggle('active', mode === 'simulate');
    document.getElementById('current-mode').innerText = mode === 'design' ? "Draw Layout (Drag background to draw, drag endpoints to move, right-click to delete)" : "Test Display (Click segments!)";
    canvas.style.cursor = mode === 'design' ? 'crosshair' : 'pointer';
    render();
}

function clearCanvas() {
    if (confirm("Are you sure you want to clear your current layout?")) {
        segments = [];
        render();
    }
}

// 💾 UPGRADED EXPORT FUNCTION: Custom filenames based on date, time, and segment count
async function exportLayout() {
    if (segments.length === 0) {
        alert("Your canvas is empty! Draw a layout before saving.");
        return;
    }

    // 1. Generate the smart dynamic filename components
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0'); // Months are 0-11 in JS
    const dd = String(now.getDate()).padStart(2, '0');
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const segCount = segments.length;

    // Your exact pattern: custom-display_mm-DD-YYYY_HH-MM_#-segments.json
    const defaultFilename = `custom-display_${mm}-${dd}-${yyyy}_${hh}-${min}_${segCount}-segments.json`;

    // 2. Try using the modern Folder/Save Picker API
    if ('showSaveFilePicker' in window) {
        try {
            const options = {
                suggestedName: defaultFilename, // Uses our smart name as the starting suggestion!
                types: [{
                    description: 'JSON Configuration Files',
                    accept: { 'application/json': ['.json'] }
                }],
            };

            const handle = await window.showSaveFilePicker(options);
            const writable = await handle.createWritable();
            await writable.write(JSON.stringify(segments, null, 2));
            await writable.close();
            alert("Layout saved successfully!");
        } catch (error) {
            if (error.name !== 'AbortError') {
                console.error(error);
                alert("An error occurred while trying to save the file.");
            }
        }
    } 
    // 3. Fallback Mode: Ask the user to confirm/edit the name, then trigger download
    else {
        // Prompt the user with our smart default name, letting them change it if they want
        const userFilename = prompt(
            "Your browser doesn't support folder picking.\nEncountered download fallback. Enter a filename:", 
            defaultFilename
        );

        // If the user clicks "Cancel", stop the download process entirely
        if (userFilename === null) return;

        // Ensure the file ends with .json if the user accidentally deleted the extension
        const finalFilename = userFilename.endsWith('.json') ? userFilename : `${userFilename}.json`;

        // Create the classic web download link download trigger
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(segments, null, 2));
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute("href", dataStr);
        downloadAnchor.setAttribute("download", finalFilename);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
    }
}

function importLayout(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const parsedSegments = JSON.parse(e.target.result);
            if (Array.isArray(parsedSegments)) {
                segments = parsedSegments;
                render();
                alert("Layout loaded successfully!");
            } else {
                alert("Invalid file format.");
            }
        } catch (error) {
            alert("Error reading file.");
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

// Helper to see if a click is close to a line segment endpoint
function getPointAtPosition(x, y) {
    const clickRadius = 8; // Sensible hit-box radius for clicking nodes
    for (let seg of segments) {
        // Check start point (x1, y1)
        if (Math.hypot(x - seg.x1, y - seg.y1) < clickRadius) {
            return { segment: seg, pointKey: 'p1' };
        }
        // Check end point (x2, y2)
        if (Math.hypot(x - seg.x2, y - seg.y2) < clickRadius) {
            return { segment: seg, pointKey: 'p2' };
        }
    }
    return null;
}

function getDistanceToSegment(x, y, seg) {
    const A = x - seg.x1;
    const B = y - seg.y1;
    const C = seg.x2 - seg.x1;
    const D = seg.y2 - seg.y1;
    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    if (lenSq !== 0) param = dot / lenSq;

    let xx, yy;
    if (param < 0) { xx = seg.x1; yy = seg.y1; }
    else if (param > 1) { xx = seg.x2; yy = seg.y2; }
    else { xx = seg.x1 + param * C; yy = seg.y1 + param * D; }

    const dx = x - xx;
    const dy = y - yy;
    return Math.sqrt(dx * dx + dy * dy);
}

// MOUSE DOWN: Detect drawing vs node dragging vs simulation clicking
canvas.addEventListener('mousedown', (e) => {
    // Ignore right clicks here (handled by contextmenu listener instead)
    if (e.button === 2) return; 

    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (mode === 'design') {
        const hitPoint = getPointAtPosition(mouseX, mouseY);
        
        if (hitPoint) {
            // User clicked a point, switch to drag-and-drop mode
            draggedPoint = hitPoint;
        } else {
            // User clicked empty space, start drawing a new line
            isDrawing = true;
            startX = Math.round(mouseX / 20) * 20;
            startY = Math.round(mouseY / 20) * 20;
        }
    } else if (mode === 'simulate') {
        segments.forEach(seg => {
            if (getDistanceToSegment(mouseX, mouseY, seg) < 15) {
                seg.active = !seg.active;
            }
        });
        render();
    }
});

// MOUSE MOVE: Handles live rendering while dragging or drawing
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const gridX = Math.round(mouseX / 20) * 20;
    const gridY = Math.round(mouseY / 20) * 20;

    if (mode === 'design') {
        if (draggedPoint) {
            // Update the coordinates of the node being dragged
            if (draggedPoint.pointKey === 'p1') {
                draggedPoint.segment.x1 = gridX;
                draggedPoint.segment.y1 = gridY;
            } else {
                draggedPoint.segment.x2 = gridX;
                draggedPoint.segment.y2 = gridY;
            }
            render();
        } else if (isDrawing) {
            // Show real-time rubber banding line preview
            render();
            ctx.beginPath();
            ctx.moveTo(startX, startY);
            ctx.lineTo(gridX, gridY);
            ctx.strokeStyle = 'rgba(0, 255, 204, 0.4)';
            ctx.lineWidth = 4;
            ctx.stroke();
        }
    }
});

// MOUSE UP: Finish actions
canvas.addEventListener('mouseup', (e) => {
    if (draggedPoint) {
        // Clean up identical points if a segment gets shrunk to nothing
        if (draggedPoint.segment.x1 === draggedPoint.segment.x2 && draggedPoint.segment.y1 === draggedPoint.segment.y2) {
            segments = segments.filter(s => s !== draggedPoint.segment);
        }
        draggedPoint = null;
        render();
    }

    if (isDrawing) {
        isDrawing = false;
        const rect = canvas.getBoundingClientRect();
        const endX = Math.round((e.clientX - rect.left) / 20) * 20;
        const endY = Math.round((e.clientY - rect.top) / 20) * 20;

        if (startX !== endX || startY !== endY) {
            segments.push({ x1: startX, y1: startY, x2: endX, y2: endY, active: false });
        }
        render();
    }
});

// RIGHT CLICK: Handle deleting segments with verification
canvas.addEventListener('contextmenu', (e) => {
    if (mode !== 'design') return;
    
    e.preventDefault(); // Stop standard browser menu from opening
    
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Find if click landed on a segment line
    const targetIndex = segments.findIndex(seg => getDistanceToSegment(mouseX, mouseY, seg) < 12);

    if (targetIndex !== -1) {
        if (confirm("Delete this segment?")) {
            segments.splice(targetIndex, 1);
            render();
        }
    }
});

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    if (mode === 'design') {
        ctx.strokeStyle = '#222226';
        ctx.lineWidth = 1;
        for(let i = 0; i < canvas.width; i += 20) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, canvas.height); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(canvas.width, i); ctx.stroke();
        }
    }

    // Render segment lines
    segments.forEach(seg => {
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        
        if (seg.active) {
            ctx.strokeStyle = '#00ffcc';
            ctx.lineWidth = 8;
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#00ffcc';
        } else {
            ctx.strokeStyle = '#33333b';
            ctx.lineWidth = 6;
            ctx.shadowBlur = 0;
        }
        ctx.lineCap = 'round';
        ctx.stroke();
    });
    ctx.shadowBlur = 0;

    // NEW: Render guide point handles ONLY in design mode
    if (mode === 'design') {
        segments.forEach(seg => {
            ctx.fillStyle = '#60a5fa'; // Bright blue coordinate handle dots
            
            ctx.beginPath();
            ctx.arc(seg.x1, seg.y1, 4, 0, 2 * Math.PI);
            ctx.fill();
            
            ctx.beginPath();
            ctx.arc(seg.x2, seg.y2, 4, 0, 2 * Math.PI);
            ctx.fill();
        });
    }
}

render();
