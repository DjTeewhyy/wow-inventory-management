// stock-validation.js
// Customer-side stock validation for WOW Surprise Package

const supabaseUrl = 'https://iprvlmoxypuwyasauvih.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlwcnZsbW94eXB1d3lhc2F1dmloIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjI0MjUyNTAsImV4cCI6MjA3ODAwMTI1MH0.p3R1QBzIzfx_vze8aRi27aAn2Ss2I5ctpJyLzlRiUL0';
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

// ====== DISPLAY STOCK STATUS ON PRODUCT PAGE ======
async function displayStockStatus(productId, badgeElementId = 'stock-badge') {
    try {
        const { data: product, error } = await supabase
            .from('products')
            .select('stock, low_stock_threshold, name')
            .eq('id', productId)
            .single();

        if (error) throw error;

        const badge = document.getElementById(badgeElementId);
        const stock = product.stock || 0;
        const threshold = product.low_stock_threshold || 5;
        
        if (stock === 0) {
            badge.innerHTML = '<span style="color: #f44336; font-weight: bold;">❌ Out of Stock</span>';
            
            // Disable add to cart button
            const addToCartBtn = document.getElementById('add-to-cart-btn');
            if (addToCartBtn) {
                addToCartBtn.disabled = true;
                addToCartBtn.style.background = '#ccc';
                addToCartBtn.style.cursor = 'not-allowed';
                addToCartBtn.textContent = 'Out of Stock';
            }
        } else if (stock <= threshold) {
            badge.innerHTML = `<span style="color: #ff9800; font-weight: bold;">⚠️ Only ${stock} left in stock!</span>`;
        } else {
            badge.innerHTML = '<span style="color: #4caf50; font-weight: bold;">✅ In Stock</span>';
        }

        return { stock, available: stock > 0 };
    } catch (error) {
        console.error('Error checking stock:', error);
        return { stock: 0, available: false };
    }
}

// ====== CHECK STOCK BEFORE ADDING TO CART ======
async function checkStockBeforeAddToCart(productId, requestedQuantity) {
    try {
        const { data: product, error } = await supabase
            .from('products')
            .select('stock, name')
            .eq('id', productId)
            .single();

        if (error) throw error;

        const stock = product.stock || 0;

        if (stock === 0) {
            alert(`Sorry, "${product.name}" is currently out of stock.`);
            return false;
        }

        if (requestedQuantity > stock) {
            alert(`Sorry, only ${stock} units of "${product.name}" are available.`);
            return false;
        }

        return true;
    } catch (error) {
        console.error('Error checking stock:', error);
        alert('Unable to verify stock. Please try again.');
        return false;
    }
}

// ====== ADD TO CART WITH STOCK VALIDATION ======
async function addToCart(productId, quantity, productName, price) {
    // Check stock first
    const stockAvailable = await checkStockBeforeAddToCart(productId, quantity);
    
    if (!stockAvailable) {
        return false;
    }

    // Get existing cart from localStorage
    let cart = JSON.parse(localStorage.getItem('cart')) || [];

    // Check if product already in cart
    const existingItemIndex = cart.findIndex(item => item.product_id === productId);

    if (existingItemIndex > -1) {
        // Update quantity
        const newQuantity = cart[existingItemIndex].quantity + quantity;
        
        // Verify new quantity doesn't exceed stock
        const stockCheck = await checkStockBeforeAddToCart(productId, newQuantity);
        if (!stockCheck) {
            return false;
        }
        
        cart[existingItemIndex].quantity = newQuantity;
    } else {
        // Add new item
        cart.push({
            product_id: productId,
            name: productName,
            price: price,
            quantity: quantity,
            added_at: new Date().toISOString()
        });
    }

    // Save to localStorage
    localStorage.setItem('cart', JSON.stringify(cart));
    
    // Update cart count display
    updateCartCount();
    
    alert(`✅ ${productName} added to cart!`);
    return true;
}

// ====== UPDATE CART COUNT DISPLAY ======
function updateCartCount() {
    const cart = JSON.parse(localStorage.getItem('cart')) || [];
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    
    const cartCountElement = document.getElementById('cart-count');
    if (cartCountElement) {
        cartCountElement.textContent = totalItems;
    }
}

// ====== VALIDATE CART BEFORE CHECKOUT ======
async function validateCartStock() {
    const cart = JSON.parse(localStorage.getItem('cart')) || [];
    
    if (cart.length === 0) {
        alert('Your cart is empty!');
        return false;
    }

    const unavailableItems = [];
    const updatedCart = [];

    for (const item of cart) {
        try {
            const { data: product, error } = await supabase
                .from('products')
                .select('stock, name')
                .eq('id', item.product_id)
                .single();

            if (error) throw error;

            const stock = product.stock || 0;

            if (stock === 0) {
                unavailableItems.push(`${item.name} is out of stock`);
            } else if (item.quantity > stock) {
                unavailableItems.push(`${item.name}: Only ${stock} available (you have ${item.quantity} in cart)`);
                // Update cart quantity to available stock
                item.quantity = stock;
                updatedCart.push(item);
            } else {
                updatedCart.push(item);
            }
        } catch (error) {
            console.error('Error validating item:', error);
            unavailableItems.push(`${item.name}: Unable to verify stock`);
        }
    }

    if (unavailableItems.length > 0) {
        alert('Some items in your cart are unavailable:\n\n' + unavailableItems.join('\n') + '\n\nPlease update your cart.');
        
        // Update cart with available quantities
        localStorage.setItem('cart', JSON.stringify(updatedCart));
        return false;
    }

    return true;
}

// ====== PROCESS ORDER AND DECREASE STOCK ======
async function processOrderAndUpdateStock(orderId, cartItems) {
    try {
        for (const item of cartItems) {
            // Get current stock
            const { data: product, error: fetchError } = await supabase
                .from('products')
                .select('stock')
                .eq('id', item.product_id)
                .single();

            if (fetchError) throw fetchError;

            const currentStock = product.stock || 0;
            const newStock = Math.max(0, currentStock - item.quantity);

            // Update stock
            const { error: updateError } = await supabase
                .from('products')
                .update({ 
                    stock: newStock,
                    last_stock_update: new Date().toISOString()
                })
                .eq('id', item.product_id);

            if (updateError) throw updateError;

            // Log stock change
            await supabase
                .from('stock_history')
                .insert({
                    product_id: item.product_id,
                    change_amount: -item.quantity,
                    previous_stock: currentStock,
                    new_stock: newStock,
                    reason: `Order #${orderId}`,
                    changed_by: 'Customer Purchase'
                });
        }

        // Clear cart after successful order
        localStorage.removeItem('cart');
        updateCartCount();
        
        return true;
    } catch (error) {
        console.error('Error updating stock after order:', error);
        return false;
    }
}

// ====== PREVENT CHECKOUT IF STOCK = 0 ======
async function proceedToCheckout() {
    // Validate stock before allowing checkout
    const isValid = await validateCartStock();
    
    if (!isValid) {
        return false;
    }

    // If validation passes, proceed to checkout page
    window.location.href = 'checkout.html';
}

// ====== GET CART ITEMS ======
function getCart() {
    return JSON.parse(localStorage.getItem('cart')) || [];
}

// ====== REMOVE ITEM FROM CART ======
function removeFromCart(productId) {
    let cart = getCart();
    cart = cart.filter(item => item.product_id !== productId);
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartCount();
}

// ====== UPDATE CART ITEM QUANTITY ======
async function updateCartQuantity(productId, newQuantity) {
    if (newQuantity <= 0) {
        removeFromCart(productId);
        return true;
    }

    // Check stock availability
    const stockAvailable = await checkStockBeforeAddToCart(productId, newQuantity);
    
    if (!stockAvailable) {
        return false;
    }

    let cart = getCart();
    const itemIndex = cart.findIndex(item => item.product_id === productId);
    
    if (itemIndex > -1) {
        cart[itemIndex].quantity = newQuantity;
        localStorage.setItem('cart', JSON.stringify(cart));
        updateCartCount();
        return true;
    }
    
    return false;
}

// ====== INITIALIZE ON PAGE LOAD ======
document.addEventListener('DOMContentLoaded', function() {
    updateCartCount();
});

// Export functions for use in other scripts
window.StockValidation = {
    displayStockStatus,
    checkStockBeforeAddToCart,
    addToCart,
    validateCartStock,
    processOrderAndUpdateStock,
    proceedToCheckout,
    getCart,
    removeFromCart,
    updateCartQuantity,
    updateCartCount
};