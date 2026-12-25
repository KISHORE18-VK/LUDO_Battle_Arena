// Simple build verification
const { execSync } = require('child_process');
try {
  // Change to the frontend directory
  process.chdir('C:\\Users\\KISHORE S\\OneDrive\\Desktop\\Ludo-Battle-Arena\\frontend');
  const result = execSync('npx tsc --noEmit', { encoding: 'utf8', stdio: 'inherit' });
  console.log('\nTypeScript check PASSED');
  process.exit(0);
} catch (e) {
  console.log('\nTypeScript check FAILED');
  process.exit(1);
}