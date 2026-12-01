// Interface text. English is the reference. Amharic and Afaan Oromoo were written by an AI and should be reviewed by a native speaker.
export const UI_LANGS = [['en', 'English'], ['am', 'አማርኛ'], ['om', 'Afaan Oromoo']];
export const ALL_LANGS = [['en', 'English'], ['am', 'አማርኛ (Amharic)'], ['om', 'Afaan Oromoo'], ['ar', 'العربية (Arabic)'], ['fr', 'Français'], ['es', 'Español'], ['sw', 'Kiswahili']];

const S = {
  en: {
    newChat: 'New conversation', history: 'History', projects: 'My Projects', documents: 'Documents', memory: 'Memory', reminders: 'Reminders', settings: 'Settings', signOut: 'Sign out',
    signIn: 'Sign in', createAccount: 'Create account', email: 'Email', password: 'Password', yourName: 'Your name', code: 'Invitation code',
    welcomeTitle: 'Meet your AI human assistant', welcomeSub: 'Choose how I look and the language we start with. You can change this any time.',
    start: 'Start', typeMessage: 'Type a message…', send: 'Send', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…', ready: 'Ready',
    live: 'Live conversation', mute: 'Mute voice', unmute: 'Unmute voice', stop: 'Stop', web: 'Web search', attach: 'Attach document',
    greet: 'Hello! How can I help you today?', tryAsking: 'Try asking', online: 'Online', offline: 'Offline',
    save: 'Save', cancel: 'Cancel', delete: 'Delete', edit: 'Edit', add: 'Add', search: 'Search', copy: 'Copy', download: 'Download', close: 'Close',
    saveMemory: 'Save to memory?', addReminder: 'Add this reminder?', yes: 'Yes, save', no: 'No thanks',
    language: 'Language', assistant: 'Assistant', voice: 'Voice', appearance: 'Appearance', privacy: 'Privacy & data', about: 'About',
    female: 'Female', male: 'Male', speed: 'Speaking speed', volume: 'Volume', dark: 'Dark', light: 'Light'
  },
  am: {
    newChat: 'አዲስ ውይይት', history: 'ታሪክ', projects: 'ፕሮጀክቶቼ', documents: 'ሰነዶች', memory: 'ትውስታ', reminders: 'አስታዋሾች', settings: 'ቅንብሮች', signOut: 'ውጣ',
    signIn: 'ግባ', createAccount: 'መለያ ክፈት', email: 'ኢሜይል', password: 'የይለፍ ቃል', yourName: 'ስምዎ', code: 'የግብዣ ኮድ',
    welcomeTitle: 'የእርስዎን AI ረዳት ያግኙ', welcomeSub: 'መልኬንና የምንጀምርበትን ቋንቋ ይምረጡ። በማንኛውም ጊዜ መቀየር ይችላሉ።',
    start: 'ጀምር', typeMessage: 'መልእክት ይጻፉ…', send: 'ላክ', listening: 'እያዳመጥኩ ነው…', thinking: 'እያሰብኩ ነው…', speaking: 'እየተናገርኩ ነው…', ready: 'ዝግጁ',
    live: 'ቀጥታ ውይይት', mute: 'ድምፅ ዝጋ', unmute: 'ድምፅ ክፈት', stop: 'አቁም', web: 'የድር ፍለጋ', attach: 'ሰነድ አያይዝ',
    greet: 'ሰላም! ዛሬ እንዴት ልርዳዎት?', tryAsking: 'ይሞክሩ', online: 'ተገናኝቷል', offline: 'አልተገናኘም',
    save: 'አስቀምጥ', cancel: 'ተው', delete: 'ሰርዝ', edit: 'አርም', add: 'ጨምር', search: 'ፈልግ', copy: 'ቅዳ', download: 'አውርድ', close: 'ዝጋ',
    saveMemory: 'በትውስታ ይቀመጥ?', addReminder: 'ይህ አስታዋሽ ይጨመር?', yes: 'አዎ፣ አስቀምጥ', no: 'አይ፣ አመሰግናለሁ',
    language: 'ቋንቋ', assistant: 'ረዳት', voice: 'ድምፅ', appearance: 'ገጽታ', privacy: 'ግላዊነትና ውሂብ', about: 'ስለ',
    female: 'ሴት', male: 'ወንድ', speed: 'የንግግር ፍጥነት', volume: 'የድምፅ መጠን', dark: 'ጨለማ', light: 'ብርሃን'
  },
  om: {
    newChat: 'Marii haaraa', history: 'Seenaa', projects: 'Piroojektiiwwan koo', documents: 'Barreeffamoota', memory: 'Yaadannoo', reminders: 'Yaadachiisaawwan', settings: 'Qindaa\'ina', signOut: 'Ba\'i',
    signIn: 'Seeni', createAccount: 'Akaawuntii banuu', email: 'Imeelii', password: 'Jecha icciitii', yourName: 'Maqaa kee', code: 'Koodii affeerraa',
    welcomeTitle: 'Gargaaraa AI kee wal baruu', welcomeSub: 'Bifa koo fi afaan eegalluu filadhu. Yeroo kamiyyuu jijjiiruu dandeessa.',
    start: 'Jalqabi', typeMessage: 'Ergaa barreessi…', send: 'Ergi', listening: 'Dhaggeeffachaa jira…', thinking: 'Yaadaa jira…', speaking: 'Dubbachaa jira…', ready: 'Qophiidha',
    live: 'Marii kallattii', mute: 'Sagalee cufi', unmute: 'Sagalee bani', stop: 'Dhaabi', web: 'Barbaacha interneetii', attach: 'Barreeffama maxxansi',
    greet: 'Akkam! Har\'a akkamitti si gargaaruu danda\'a?', tryAsking: 'Yaali', online: 'Walqabate', offline: 'Hin walqabne',
    save: 'Olkaa\'i', cancel: 'Dhiisi', delete: 'Haqi', edit: 'Gulaali', add: 'Dabali', search: 'Barbaadi', copy: 'Waraabi', download: 'Buufadhu', close: 'Cufi',
    saveMemory: 'Yaadannootti olkaa\'amu?', addReminder: 'Yaadachiisni kun dabalamu?', yes: 'Eeyyee, olkaa\'i', no: 'Lakki, galatoomi',
    language: 'Afaan', assistant: 'Gargaaraa', voice: 'Sagalee', appearance: 'Bifa', privacy: 'Iccitii fi daataa', about: 'Waa\'ee',
    female: 'Dubartii', male: 'Dhiira', speed: 'Saffisa dubbii', volume: 'Ol-ka\'umsa sagalee', dark: 'Dukkana', light: 'Ifa'
  }
};
export const makeT = (lang) => (key) => S[lang]?.[key] ?? S.en[key] ?? key;
